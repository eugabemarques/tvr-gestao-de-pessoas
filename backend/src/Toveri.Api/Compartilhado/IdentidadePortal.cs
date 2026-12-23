using System.Collections.Concurrent;
using System.Net.Http.Headers;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;

namespace Toveri.Api.Compartilhado;

/// <summary>Quem está no portal: e-mail (minúsculas) e nome da conta Microsoft.</summary>
public sealed record PessoaPortal(string Email, string Nome);

/// <summary>
/// Confere quem chama as rotas /api/portal (o Portal TOVERI, outro site, sem o cookie deste sistema).
/// O portal manda o token do Microsoft Graph que o login dele (App Service) já tem. Aqui:
/// 1. o token precisa ser do locatário da TOVERI (campo tid) e não estar vencido;
/// 2. o próprio Microsoft Graph confirma o token e diz de quem é (GET /me) — nada de assinatura feita à mão;
/// 3. contas de convidados (#EXT#) não entram.
/// O resultado fica guardado por até 10 minutos (pelo resumo do token, nunca o token em si).
/// Não precisa de nenhuma permissão nova: o token é o da própria pessoa, para ler o próprio perfil.
/// </summary>
public sealed class IdentidadePortal
{
    private static readonly TimeSpan Validade = TimeSpan.FromMinutes(10);
    private readonly HttpClient _http;
    private readonly string _tenant;
    private readonly string? _devEmail;
    private readonly ConcurrentDictionary<string, (PessoaPortal Pessoa, DateTimeOffset Ate)> _cache = new();

    public IdentidadePortal(IConfiguration cfg, IHostEnvironment env, HttpClient? http = null)
    {
        _http = http ?? new HttpClient { Timeout = TimeSpan.FromSeconds(15) };
        _tenant = cfg["Toveri:EntraTenantId"] ?? LoginMicrosoft.TenantToveri;
        // Só em desenvolvimento: "Authorization: Bearer dev" vale como esta conta (teste do portal no computador).
        _devEmail = env.IsDevelopment() && !string.IsNullOrWhiteSpace(cfg["Toveri:PortalDevEmail"]) ? cfg["Toveri:PortalDevEmail"]!.Trim().ToLowerInvariant() : null;
    }

    public async Task<PessoaPortal?> Verificar(string? autorizacao, CancellationToken ct)
    {
        if (autorizacao is null || !autorizacao.StartsWith("Bearer ", StringComparison.OrdinalIgnoreCase)) return null;
        var token = autorizacao[7..].Trim();
        if (_devEmail is not null && token == "dev") return new PessoaPortal(_devEmail, _devEmail);
        if (token.Length is < 20 or > 12000) return null;

        var agora = DateTimeOffset.UtcNow;
        var chave = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(token)));
        if (_cache.TryGetValue(chave, out var c) && c.Ate > agora) return c.Pessoa;

        var (tid, exp) = LerToken(token);
        if (!string.Equals(tid, _tenant, StringComparison.OrdinalIgnoreCase) || exp is null || exp <= agora) return null;

        using var req = new HttpRequestMessage(HttpMethod.Get, "https://graph.microsoft.com/v1.0/me?$select=displayName,mail,userPrincipalName");
        req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        using var resp = await _http.SendAsync(req, ct);
        if (!resp.IsSuccessStatusCode) return null;
        using var doc = JsonDocument.Parse(await resp.Content.ReadAsStringAsync(ct));
        var raiz = doc.RootElement;
        string? Texto(string n) => raiz.TryGetProperty(n, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString() : null;
        var email = (Texto("mail") ?? Texto("userPrincipalName"))?.Trim().ToLowerInvariant();
        if (string.IsNullOrEmpty(email) || !email.Contains('@') || email.Contains("#ext#")) return null;
        var pessoa = new PessoaPortal(email, (Texto("displayName") ?? email).Trim());

        var ate = exp.Value < agora + Validade ? exp.Value : agora + Validade;
        _cache[chave] = (pessoa, ate);
        if (_cache.Count > 5000)
            foreach (var k in _cache.Where(x => x.Value.Ate <= agora).Select(x => x.Key).ToList()) _cache.TryRemove(k, out _);
        return pessoa;
    }

    /// <summary>Lê (sem validar) o locatário e o vencimento do token. A validação de verdade é a chamada ao Graph.</summary>
    public static (string? Tid, DateTimeOffset? Exp) LerToken(string token)
    {
        var partes = token.Split('.');
        if (partes.Length != 3) return (null, null);
        try
        {
            var b = partes[1].Replace('-', '+').Replace('_', '/');
            b = b.PadRight(b.Length + (4 - b.Length % 4) % 4, '=');
            using var doc = JsonDocument.Parse(Convert.FromBase64String(b));
            var r = doc.RootElement;
            var tid = r.TryGetProperty("tid", out var t) && t.ValueKind == JsonValueKind.String ? t.GetString() : null;
            DateTimeOffset? exp = r.TryGetProperty("exp", out var e) && e.TryGetInt64(out var s) ? DateTimeOffset.FromUnixTimeSeconds(s) : null;
            return (tid, exp);
        }
        catch (Exception x) when (x is FormatException or JsonException) { return (null, null); }
    }
}
