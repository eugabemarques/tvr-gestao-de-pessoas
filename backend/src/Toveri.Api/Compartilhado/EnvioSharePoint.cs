using System.Net;
using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using Azure.Core;
using Azure.Identity;
using Microsoft.Data.Sqlite;

namespace Toveri.Api.Compartilhado;

/// <summary>
/// Copia os cadastros para a pasta do RH no SharePoint, uma pasta por setor e, dentro dela, uma por colaborador:
///   &lt;pasta&gt;/&lt;Setor&gt;/&lt;Nome do colaborador&gt;/Cadastro.txt            (dados da ficha)
///   &lt;pasta&gt;/&lt;Setor&gt;/&lt;Nome do colaborador&gt;/&lt;Documento&gt;.pdf     (cada anexo, com o nome do documento)
/// Sem setor escolhido, a pasta do colaborador fica em "Sem setor". Quando o colaborador muda de setor (ou a pasta
/// ainda está na raiz, como antes de 12/2026), a pasta dele é movida inteira para a do setor novo.
/// Nunca apaga nada no SharePoint. O que falhar fica pendente e é reenviado a cada minuto.
///
/// Autenticação: identidade gerenciada do App Service, com a permissão Sites.Selected do Microsoft Graph
/// e gravação liberada só no site do Administrativo (sem senha guardada em lugar nenhum).
/// Configuração: Toveri__SpDriveId e Toveri__SpPastaId (biblioteca e pasta de destino).
/// </summary>
public sealed class EnvioSharePoint : BackgroundService
{
    private readonly EstadoCompartilhado _estado;
    private readonly ILogger<EnvioSharePoint> _log;
    private readonly string? _drive, _pasta;
    private readonly TokenCredential _credencial;
    private readonly HttpClient _http;
    private const string Graph = "https://graph.microsoft.com/v1.0";
    /// <summary>Pasta de quem ainda não tem setor.</summary>
    public const string SemSetor = "Sem setor";
    private readonly SemaphoreSlim _acordar = new(0);
    private readonly SemaphoreSlim _trava = new(1, 1);

    /// <param name="http">Só nos testes (Graph simulado); em produção, null.</param>
    /// <param name="credencial">Só nos testes. Em produção: o aplicativo "Gestão de Pessoas - Envio SharePoint"
    /// (Toveri:SpTenantId, SpClientId e SpClientSecret, como o PEAT) ou, sem eles, a identidade gerenciada do App Service.</param>
    public EnvioSharePoint(EstadoCompartilhado estado, IConfiguration cfg, ILogger<EnvioSharePoint> log, HttpMessageHandler? http = null, TokenCredential? credencial = null)
    {
        _estado = estado;
        _log = log;
        _drive = cfg["Toveri:SpDriveId"];
        _pasta = cfg["Toveri:SpPastaId"];
        _http = http is null ? new HttpClient() : new HttpClient(http);
        _http.Timeout = TimeSpan.FromMinutes(5);
        _credencial = credencial ?? Credencial(cfg);
        using var c = _estado.Conexao();
        using (var cmd = c.CreateCommand())
        {
            cmd.CommandText = """
                CREATE TABLE IF NOT EXISTS sp_pastas(pessoa_id TEXT PRIMARY KEY, nome TEXT UNIQUE NOT NULL);
                CREATE TABLE IF NOT EXISTS sp_envios(
                  chave TEXT PRIMARY KEY, pessoa_id TEXT NOT NULL, tipo TEXT NOT NULL, fid TEXT, nome_arquivo TEXT NOT NULL,
                  conteudo TEXT, situacao TEXT NOT NULL, tentativas INTEGER NOT NULL DEFAULT 0, erro TEXT, atualizado_em TEXT);
                """;
            cmd.ExecuteNonQuery();
        }
        // Pasta do setor em que a pasta do colaborador está hoje (NULL = na raiz, como antes das pastas por setor).
        using (var cmd = c.CreateCommand())
        {
            cmd.CommandText = "SELECT COUNT(*) FROM pragma_table_info('sp_pastas') WHERE name='setor'";
            if (Convert.ToInt64(cmd.ExecuteScalar()) == 0)
            {
                using var alt = c.CreateCommand();
                alt.CommandText = "ALTER TABLE sp_pastas ADD COLUMN setor TEXT";
                alt.ExecuteNonQuery();
            }
        }
    }

    /// <summary>Aplicativo com segredo (Sites.Selected liberado só no site do RH), como o PEAT; senão, a identidade gerenciada.</summary>
    private static TokenCredential Credencial(IConfiguration cfg)
    {
        string? t = cfg["Toveri:SpTenantId"], c = cfg["Toveri:SpClientId"], k = cfg["Toveri:SpClientSecret"];
        return string.IsNullOrWhiteSpace(t) || string.IsNullOrWhiteSpace(c) || string.IsNullOrWhiteSpace(k)
            ? new ManagedIdentityCredential(ManagedIdentityId.SystemAssigned)
            : new ClientSecretCredential(t, c, k);
    }

    public bool Configurado => !string.IsNullOrWhiteSpace(_drive) && !string.IsNullOrWhiteSpace(_pasta);

    /// <summary>Chamado depois de cada gravação: agenda o envio das fichas e anexos dessas pessoas.</summary>
    public void Agendar(IEnumerable<JsonNode?> pessoas)
    {
        using var c = _estado.Conexao();
        foreach (var p in pessoas.OfType<JsonObject>())
        {
            var pid = p["id"]?.ToString();
            if (string.IsNullOrEmpty(pid)) continue;
            // Ficha: reenvia sempre que os dados mudarem.
            var ficha = Ficha(p);
            Upsert(c, $"ficha|{pid}", pid, "ficha", null, "Cadastro.txt", ficha);
            // Anexos: cada arquivo (fid) uma vez; se o anexo daquele documento for trocado, o novo também vai.
            foreach (var d in (p["docs"] as JsonArray ?? []).OfType<JsonObject>())
            {
                var fid = d["fid"]?.GetValue<string>();
                if (string.IsNullOrEmpty(fid)) continue;
                Upsert(c, $"arq|{fid}", pid, "arquivo", fid, NomeDocumento(d), null);
            }
        }
        _acordar.Release();
    }

    private static void Upsert(SqliteConnection c, string chave, string pid, string tipo, string? fid, string nome, string? conteudo)
    {
        using var cmd = c.CreateCommand();
        // Arquivo já enviado não volta para a fila; ficha volta só se o conteúdo mudou.
        cmd.CommandText = """
            INSERT INTO sp_envios(chave,pessoa_id,tipo,fid,nome_arquivo,conteudo,situacao,atualizado_em)
            VALUES($k,$p,$t,$f,$n,$c,'pendente',$q)
            ON CONFLICT(chave) DO UPDATE SET
              nome_arquivo=excluded.nome_arquivo,
              situacao=CASE WHEN sp_envios.tipo='ficha' AND IFNULL(sp_envios.conteudo,'')<>IFNULL(excluded.conteudo,'')
                            THEN 'pendente' ELSE sp_envios.situacao END,
              tentativas=CASE WHEN sp_envios.tipo='ficha' AND IFNULL(sp_envios.conteudo,'')<>IFNULL(excluded.conteudo,'')
                            THEN 0 ELSE sp_envios.tentativas END,
              conteudo=excluded.conteudo, atualizado_em=excluded.atualizado_em
            """;
        cmd.Parameters.AddWithValue("$k", chave);
        cmd.Parameters.AddWithValue("$p", pid);
        cmd.Parameters.AddWithValue("$t", tipo);
        cmd.Parameters.AddWithValue("$f", (object?)fid ?? DBNull.Value);
        cmd.Parameters.AddWithValue("$n", nome);
        cmd.Parameters.AddWithValue("$c", (object?)conteudo ?? DBNull.Value);
        cmd.Parameters.AddWithValue("$q", DateTime.UtcNow.ToString("O"));
        cmd.ExecuteNonQuery();
    }

    protected override async Task ExecuteAsync(CancellationToken parar)
    {
        if (!Configurado) { _log.LogWarning("SharePoint não configurado (Toveri:SpDriveId / Toveri:SpPastaId)."); return; }
        // Ao iniciar, garante que todo mundo que já está cadastrado entra na fila.
        try { Agendar((_estado.Ler().Dados?["people"] as JsonArray ?? []).ToList()); }
        catch (Exception e) { _log.LogError(e, "Falha ao preparar a fila do SharePoint"); }
        while (!parar.IsCancellationRequested)
        {
            try { await Processar(parar); }
            catch (Exception e) when (e is not OperationCanceledException) { _log.LogError(e, "Falha no envio ao SharePoint"); }
            await _acordar.WaitAsync(TimeSpan.FromMinutes(1), parar).ContinueWith(_ => { }, TaskScheduler.Default);
        }
    }

    public async Task<int> Processar(CancellationToken parar)
    {
        await _trava.WaitAsync(parar);
        try
        {
            var pessoas = (_estado.Ler().Dados?["people"] as JsonArray ?? []).OfType<JsonObject>()
                .GroupBy(p => p["id"]?.ToString() ?? "").ToDictionary(g => g.Key, g => g.Last());
            string? token = null;
            async Task<string> Token() => token ??= (await _credencial.GetTokenAsync(new TokenRequestContext(["https://graph.microsoft.com/.default"]), parar)).Token;

            // 1) Pastas no setor errado (mudança de setor ou pasta antiga na raiz): move a pasta inteira.
            var pastasAMover = new List<(string Pid, string Nome, string? Atual, string Destino)>();
            using (var c = _estado.Conexao())
            using (var cmd = c.CreateCommand())
            {
                cmd.CommandText = "SELECT pessoa_id,nome,setor FROM sp_pastas";
                using var r = cmd.ExecuteReader();
                while (r.Read())
                {
                    if (!pessoas.TryGetValue(r.GetString(0), out var p)) continue;
                    var destino = PastaDoSetor(p);
                    var atual = r.IsDBNull(2) ? null : r.GetString(2);
                    if (atual != destino) pastasAMover.Add((r.GetString(0), r.GetString(1), atual, destino));
                }
            }
            foreach (var m in pastasAMover)
            {
                var st = await MoverPasta(m.Nome, m.Atual, m.Destino, await Token(), parar);
                if (st is null) DefinirSetor(m.Pid, m.Destino);
                else if (st is HttpStatusCode.Unauthorized or HttpStatusCode.Forbidden) return 0; // sem permissão: tenta depois
            }

            var pendentes = new List<(string Chave, string Pid, string Tipo, string? Fid, string Nome, string? Conteudo)>();
            using (var c = _estado.Conexao())
            using (var cmd = c.CreateCommand())
            {
                cmd.CommandText = "SELECT chave,pessoa_id,tipo,fid,nome_arquivo,conteudo FROM sp_envios WHERE situacao='pendente' ORDER BY tipo DESC LIMIT 200";
                using var r = cmd.ExecuteReader();
                while (r.Read())
                    pendentes.Add((r.GetString(0), r.GetString(1), r.GetString(2), r.IsDBNull(3) ? null : r.GetString(3),
                        r.GetString(4), r.IsDBNull(5) ? null : r.GetString(5)));
            }
            if (pendentes.Count == 0) return 0;

            var enviados = 0;
            foreach (var e in pendentes)
            {
                if (!pessoas.TryGetValue(e.Pid, out var pessoa)) { Marcar(e.Chave, "ignorado", "Colaborador removido."); continue; }
                byte[] conteudo;
                if (e.Tipo == "ficha") conteudo = Encoding.UTF8.GetPreamble().Concat(Encoding.UTF8.GetBytes(e.Conteudo ?? "")).ToArray();
                else
                {
                    var a = e.Fid is null ? null : _estado.Arquivo(e.Fid);
                    if (a is null) { Marcar(e.Chave, "ignorado", "Arquivo não encontrado no servidor."); continue; }
                    conteudo = await File.ReadAllBytesAsync(a.Value.Caminho, parar);
                }
                var (setorPasta, pasta) = PastaDaPessoa(e.Pid, pessoa);
                // a pasta ainda não foi movida para o setor certo (o passo 1 falhou): espera a próxima rodada
                if (setorPasta != PastaDoSetor(pessoa)) continue;
                var caminho = Uri.EscapeDataString(setorPasta) + "/" + Uri.EscapeDataString(pasta) + "/" + Uri.EscapeDataString(e.Nome);
                var url = $"{Graph}/drives/{_drive}/items/{_pasta}:/{caminho}:/content?@microsoft.graph.conflictBehavior=replace";
                using var req = new HttpRequestMessage(HttpMethod.Put, url) { Content = new ByteArrayContent(conteudo) };
                req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", await Token());
                using var resp = await _http.SendAsync(req, parar);
                if (resp.IsSuccessStatusCode) { Marcar(e.Chave, "enviado", null); enviados++; }
                else
                {
                    var corpo = await resp.Content.ReadAsStringAsync(parar);
                    _log.LogWarning("SharePoint {Status} ao enviar {Nome}: {Corpo}", (int)resp.StatusCode, e.Nome, corpo.Length > 300 ? corpo[..300] : corpo);
                    Marcar(e.Chave, "pendente", $"{(int)resp.StatusCode} {resp.StatusCode}", contar: true);
                    if (resp.StatusCode is HttpStatusCode.Unauthorized or HttpStatusCode.Forbidden) break; // sem permissão: tenta tudo de novo depois
                }
            }
            if (enviados > 0) _log.LogInformation("SharePoint: {N} arquivo(s) enviado(s).", enviados);
            return enviados;
        }
        finally { _trava.Release(); }
    }

    private void Marcar(string chave, string situacao, string? erro, bool contar = false)
    {
        using var c = _estado.Conexao();
        using var cmd = c.CreateCommand();
        cmd.CommandText = "UPDATE sp_envios SET situacao=$s, erro=$e, tentativas=tentativas+$t, atualizado_em=$q WHERE chave=$k";
        cmd.Parameters.AddWithValue("$s", situacao);
        cmd.Parameters.AddWithValue("$e", (object?)erro ?? DBNull.Value);
        cmd.Parameters.AddWithValue("$t", contar ? 1 : 0);
        cmd.Parameters.AddWithValue("$q", DateTime.UtcNow.ToString("O"));
        cmd.Parameters.AddWithValue("$k", chave);
        cmd.ExecuteNonQuery();
    }

    public JsonObject Situacao()
    {
        using var c = _estado.Conexao();
        using var cmd = c.CreateCommand();
        cmd.CommandText = "SELECT situacao, COUNT(*), MAX(erro) FROM sp_envios GROUP BY situacao";
        using var r = cmd.ExecuteReader();
        var o = new JsonObject { ["configurado"] = Configurado };
        while (r.Read()) o[r.GetString(0)] = new JsonObject { ["quantidade"] = r.GetInt64(1), ["ultimoErro"] = r.IsDBNull(2) ? null : r.GetString(2) };
        return o;
    }

    /// <summary>
    /// Pasta do setor e pasta do colaborador. O nome da pasta é fixado no primeiro envio (renomear a pessoa não cria
    /// outra pasta); uma pessoa nova já nasce na pasta do setor dela.
    /// </summary>
    private (string Setor, string Nome) PastaDaPessoa(string pid, JsonObject pessoa)
    {
        using var c = _estado.Conexao();
        using (var cmd = c.CreateCommand())
        {
            cmd.CommandText = "SELECT nome, setor FROM sp_pastas WHERE pessoa_id=$p";
            cmd.Parameters.AddWithValue("$p", pid);
            using var r = cmd.ExecuteReader();
            if (r.Read()) return (r.IsDBNull(1) ? "" : r.GetString(1), r.GetString(0));
        }
        var setor = PastaDoSetor(pessoa);
        var baseNome = Limpa(Texto(pessoa["name"]), $"Colaborador {pid}");
        var nome = baseNome;
        for (var n = 2; ; n++)
        {
            using var cmd = c.CreateCommand();
            cmd.CommandText = "INSERT OR IGNORE INTO sp_pastas(pessoa_id,nome,setor) VALUES($p,$n,$s)";
            cmd.Parameters.AddWithValue("$p", pid);
            cmd.Parameters.AddWithValue("$n", nome);
            cmd.Parameters.AddWithValue("$s", setor);
            if (cmd.ExecuteNonQuery() == 1) return (setor, nome);
            nome = $"{baseNome} ({n})";
        }
    }

    private void DefinirSetor(string pid, string setor)
    {
        using var c = _estado.Conexao();
        using var cmd = c.CreateCommand();
        cmd.CommandText = "UPDATE sp_pastas SET setor=$s WHERE pessoa_id=$p";
        cmd.Parameters.AddWithValue("$s", setor);
        cmd.Parameters.AddWithValue("$p", pid);
        cmd.ExecuteNonQuery();
    }

    /// <summary>Nome da pasta do setor do colaborador ("Sem setor" se não tiver).</summary>
    public static string PastaDoSetor(JsonObject pessoa)
    {
        var k = Texto(pessoa["setor"]).Trim();
        return k.Length == 0 ? SemSetor : Limpa(AvisosEmail.NomeSetor(k), SemSetor);
    }

    /// <summary>
    /// Move a pasta do colaborador (da raiz, se `atual` for null, ou da pasta do setor antigo) para a do setor
    /// `destino`, criando-a se precisar. null = feito (ou não havia pasta a mover); senão, o erro do Graph.
    /// Se já existir uma pasta com o mesmo nome no destino, a antiga fica onde está e os próximos envios vão para o destino.
    /// </summary>
    private async Task<HttpStatusCode?> MoverPasta(string nome, string? atual, string destino, string token, CancellationToken parar)
    {
        var origem = (atual is null ? "" : Uri.EscapeDataString(atual) + "/") + Uri.EscapeDataString(nome);
        var (stItem, item) = await Pedir(HttpMethod.Get, $"{Graph}/drives/{_drive}/items/{_pasta}:/{origem}", null, token, parar);
        if (stItem == HttpStatusCode.NotFound) return null; // nada enviado ainda: os envios já vão para o destino
        if (stItem != HttpStatusCode.OK || item?["id"] is null) return stItem;

        var (stNova, nova) = await Pedir(HttpMethod.Post, $"{Graph}/drives/{_drive}/items/{_pasta}/children",
            new JsonObject { ["name"] = destino, ["folder"] = new JsonObject(), ["@microsoft.graph.conflictBehavior"] = "fail" }, token, parar);
        if (stNova == HttpStatusCode.Conflict)
            (stNova, nova) = await Pedir(HttpMethod.Get, $"{Graph}/drives/{_drive}/items/{_pasta}:/{Uri.EscapeDataString(destino)}", null, token, parar);
        if (stNova is not (HttpStatusCode.OK or HttpStatusCode.Created) || nova?["id"] is null) return stNova;

        var (stMov, _) = await Pedir(HttpMethod.Patch, $"{Graph}/drives/{_drive}/items/{item["id"]}",
            new JsonObject { ["parentReference"] = new JsonObject { ["id"] = nova["id"]!.ToString() } }, token, parar);
        if (stMov == HttpStatusCode.OK) { _log.LogInformation("SharePoint: pasta {Nome} movida para {Destino}.", nome, destino); return null; }
        if (stMov == HttpStatusCode.Conflict) { _log.LogWarning("SharePoint: já existe {Nome} em {Destino}; a pasta antiga ficou onde estava.", nome, destino); return null; }
        return stMov;
    }

    private async Task<(HttpStatusCode, JsonObject?)> Pedir(HttpMethod metodo, string url, JsonObject? corpo, string token, CancellationToken parar)
    {
        using var req = new HttpRequestMessage(metodo, url);
        req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        if (corpo is not null) req.Content = new StringContent(corpo.ToJsonString(), Encoding.UTF8, "application/json");
        using var resp = await _http.SendAsync(req, parar);
        var texto = await resp.Content.ReadAsStringAsync(parar);
        if (!resp.IsSuccessStatusCode && resp.StatusCode is not (HttpStatusCode.NotFound or HttpStatusCode.Conflict))
            _log.LogWarning("SharePoint {Status} em {Metodo}: {Corpo}", (int)resp.StatusCode, metodo, texto.Length > 300 ? texto[..300] : texto);
        try { return (resp.StatusCode, texto.Length > 0 ? JsonNode.Parse(texto) as JsonObject : null); }
        catch (JsonException) { return (resp.StatusCode, null); }
    }

    // ---------------------------------------------------------------- nomes e ficha

    private static string Texto(JsonNode? n) => WebUtility.HtmlDecode(n is JsonValue v && v.TryGetValue(out string? s) ? s : n?.ToString() ?? "");

    public static string Limpa(string nome, string padrao = "arquivo")
    {
        nome = Regex.Replace(nome ?? "", "[\\\\/:*?\"<>|#%\\x00-\\x1f]+", "-");
        nome = Regex.Replace(nome, "\\s+", " ").Trim().Trim('.');
        if (nome.Length > 80) nome = nome[..80].Trim();
        return nome.Length == 0 ? padrao : nome;
    }

    public static string NomeDocumento(JsonObject d)
    {
        var nomeOriginal = Texto(d["name"]);
        var ext = Path.GetExtension(nomeOriginal).ToLowerInvariant();
        var campo = Texto(d["campo"]);
        if (string.IsNullOrWhiteSpace(campo)) return Limpa(nomeOriginal);
        campo = Regex.Replace(campo, "^Curso: ", "Curso - ");
        campo = Regex.Replace(campo, "^Vacina: ", "Vacina - ");
        // Mesmo documento com mais de um arquivo (ex.: frente e verso): o id evita sobrescrever.
        var fid = Texto(d["fid"]);
        return Limpa(campo) + (fid.Length >= 6 ? $" ({fid[..6]})" : "") + ext;
    }

    private static readonly (string Chave, string Rotulo)[] Campos =
    [
        ("name", "Nome completo"), ("setor", "Setor"), ("role", "Cargo"), ("unit", "Embarcação ou unidade"),
        ("rg", "RG"), ("cpf", "CPF"), ("pis", "PIS"), ("pass", "Passaporte"), ("tit", "Título de eleitor"),
        ("mae", "Nome da mãe"), ("pai", "Nome do pai"), ("email", "E-mail"), ("cel", "Celular"),
        ("emerg", "Contato de emergência"), ("rua", "Rua"), ("num", "Número"), ("bairro", "Bairro"),
        ("cidade", "Cidade"), ("cep", "CEP"),
    ];

    public static string Ficha(JsonObject p)
    {
        var sb = new StringBuilder();
        sb.AppendLine("TOVERI - Gestão de Pessoas");
        sb.AppendLine("Cadastro do colaborador (gerado automaticamente pelo sistema; edite no sistema, não aqui)");
        sb.AppendLine();
        foreach (var (k, rotulo) in Campos)
        {
            var v = Texto(p[k]);
            if (k == "setor" && v.Length > 0) v = AvisosEmail.NomeSetor(v.Trim());
            sb.AppendLine($"{rotulo}: {(string.IsNullOrWhiteSpace(v) ? "-" : v)}");
        }
        var docs = (p["docs"] as JsonArray ?? []).OfType<JsonObject>().ToList();
        sb.AppendLine();
        sb.AppendLine($"Documentos anexados: {docs.Count}");
        foreach (var d in docs) sb.AppendLine($"- {(Texto(d["campo"]) is { Length: > 0 } c ? c : "Outros")}: {Texto(d["name"])}");
        return sb.ToString();
    }
}
