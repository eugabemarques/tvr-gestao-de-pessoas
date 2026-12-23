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

/// <summary>Quem recebe os avisos: <c>Todos</c> recebe de todos os setores; <c>Setores</c>[chave do setor] só daquele setor.</summary>
public sealed record DestinatariosAvisos(List<string> Todos, Dictionary<string, List<string>> Setores)
{
    public static DestinatariosAvisos Vazio() => new([], []);
}

/// <summary>Um curso ou exame num marco de vencimento hoje.</summary>
public sealed record ItemAviso(string Colaborador, string Setor, string Curso, int Validade, int Dias);

/// <summary>E-mail de um destinatário: os itens dos setores que ele acompanha.</summary>
public sealed record MensagemAviso(string Para, List<ItemAviso> Itens);

/// <summary>
/// Avisos de vencimento por e-mail (cursos/certificados, ASO e Norueguês), a partir da hora configurada
/// (padrão 10h, horário de Brasília), um e-mail por destinatário com os itens dos setores que acompanha:
/// <list type="bullet">
/// <item>Toda <b>segunda-feira</b>: o resumo semanal, com tudo o que já venceu (até ser renovado) e o que vence
/// nos próximos 90 dias. O que vence na própria segunda vem destacado como "Vence hoje".</item>
/// <item>De <b>terça a sexta</b>: só um alerta "Vence hoje" quando algum item vence naquele dia. Na <b>sexta</b>, o
/// alerta junta também o que vence no sábado e no domingo. Sem nada vencendo, nada sai.</item>
/// <item><b>Sábado e domingo</b>: nenhum e-mail (o que vence nesses dias já foi avisado na sexta).</item>
/// </list>
///
/// Envio pelo Microsoft Graph (identidade gerenciada do App Service, sem senha), a partir da caixa
/// <c>Toveri:AvisosEmailRemetente</c>, liberada só para ela no Exchange (infra/entra/liberar-avisos-email.ps1).
/// Sem remetente configurado, nada é enviado (a prévia continua na tela). Destinatários: tela "Avisos por e-mail"
/// (só Acesso total), gravados no banco; só e-mails do domínio da empresa (<c>Toveri:AvisosEmailDominio</c>).
/// </summary>
public sealed class AvisosEmail : BackgroundService
{
    /// <summary>O resumo semanal traz o que vence em até tantos dias (além dos vencidos).</summary>
    public const int JanelaSemanal = 90;

    private static readonly TimeZoneInfo Brasilia = FusoBrasilia();
    private readonly EstadoCompartilhado _estado;
    private readonly ILogger<AvisosEmail> _log;
    private readonly IConfiguration _cfg;
    private readonly TokenCredential _credencial = new ManagedIdentityCredential(ManagedIdentityId.SystemAssigned);
    private readonly HttpClient _http = new() { Timeout = TimeSpan.FromMinutes(1) };
    private readonly SemaphoreSlim _trava = new(1, 1);

    public AvisosEmail(EstadoCompartilhado estado, IConfiguration cfg, ILogger<AvisosEmail> log)
    {
        _estado = estado;
        _cfg = cfg;
        _log = log;
        using var c = _estado.Conexao();
        using var cmd = c.CreateCommand();
        cmd.CommandText = """
            CREATE TABLE IF NOT EXISTS config(chave TEXT PRIMARY KEY, valor TEXT NOT NULL, atualizado_em TEXT, atualizado_por TEXT);
            CREATE TABLE IF NOT EXISTS avisos_envios(
              dia TEXT NOT NULL, destinatario TEXT NOT NULL, itens INTEGER NOT NULL, situacao TEXT NOT NULL,
              tentativas INTEGER NOT NULL DEFAULT 0, erro TEXT, atualizado_em TEXT, PRIMARY KEY(dia, destinatario));
            """;
        cmd.ExecuteNonQuery();
    }

    public string? Remetente => string.IsNullOrWhiteSpace(_cfg["Toveri:AvisosEmailRemetente"]) ? null : _cfg["Toveri:AvisosEmailRemetente"]!.Trim();
    public int Hora => int.TryParse(_cfg["Toveri:AvisosEmailHora"], out var h) && h is >= 0 and <= 23 ? h : 10;
    public string Dominio => (_cfg["Toveri:AvisosEmailDominio"] ?? "toveri.com.br").Trim().TrimStart('@').ToLowerInvariant();
    public string? EnderecoSistema => _cfg["Toveri:EnderecoSistema"];

    /* ---------------- destinatários (tela "Avisos por e-mail") ---------------- */

    public DestinatariosAvisos LerDestinatarios()
    {
        using var c = _estado.Conexao();
        using var cmd = c.CreateCommand();
        cmd.CommandText = "SELECT valor FROM config WHERE chave='avisos_email'";
        return cmd.ExecuteScalar() is string s ? JsonSerializer.Deserialize<DestinatariosAvisos>(s, Json) ?? DestinatariosAvisos.Vazio() : DestinatariosAvisos.Vazio();
    }

    /// <summary>Limpa (minúsculas, sem repetidos, sem vazios) e confere: só e-mails válidos do domínio da empresa.</summary>
    public (DestinatariosAvisos? Limpo, string? Erro) Validar(DestinatariosAvisos d)
    {
        var invalidos = new List<string>();
        List<string> Limpar(IEnumerable<string>? l) => (l ?? []).Select(x => x.Trim().ToLowerInvariant()).Where(x => x.Length > 0).Distinct()
            .Where(x => { var ok = EmailValido(x) && x.EndsWith("@" + Dominio, StringComparison.Ordinal); if (!ok) invalidos.Add(x); return ok; }).ToList();
        var limpo = new DestinatariosAvisos(Limpar(d.Todos),
            (d.Setores ?? []).Where(kv => !string.IsNullOrWhiteSpace(kv.Key)).ToDictionary(kv => kv.Key.Trim(), kv => Limpar(kv.Value)));
        return invalidos.Count > 0
            ? (null, "Só e-mails da empresa (@" + Dominio + "). Confira: " + string.Join(", ", invalidos.Distinct()))
            : (limpo, null);
    }

    public void GravarDestinatarios(DestinatariosAvisos d, string usuario)
    {
        using var c = _estado.Conexao();
        using var cmd = c.CreateCommand();
        cmd.CommandText = """
            INSERT INTO config(chave,valor,atualizado_em,atualizado_por) VALUES('avisos_email',$v,$t,$u)
            ON CONFLICT(chave) DO UPDATE SET valor=excluded.valor, atualizado_em=excluded.atualizado_em, atualizado_por=excluded.atualizado_por
            """;
        cmd.Parameters.AddWithValue("$v", JsonSerializer.Serialize(d, Json));
        cmd.Parameters.AddWithValue("$t", DateTime.UtcNow.ToString("O"));
        cmd.Parameters.AddWithValue("$u", usuario);
        cmd.ExecuteNonQuery();
        _estado.Auditar(usuario, "alterou destinatários dos avisos por e-mail", JsonSerializer.SerializeToNode(d, Json));
    }

    /* ---------------- regra dos avisos ---------------- */

    /// <summary>O dia (dias desde 01/01/1970) é segunda-feira, dia do resumo semanal?</summary>
    public static bool Segunda(int dia) => new DateOnly(1970, 1, 1).AddDays(dia).DayOfWeek == DayOfWeek.Monday;

    /// <summary>A segunda-feira do próximo resumo (hoje, se hoje for segunda).</summary>
    public static int ProximaSegunda(int hoje)
    {
        var d = hoje;
        while (!Segunda(d)) d++;
        return d;
    }

    /// <summary>Entra no resumo semanal? <paramref name="dias"/> = validade − hoje (negativo = vencido).</summary>
    public static bool NoResumo(int dias) => dias <= JanelaSemanal;

    /// <summary>Resumo semanal: vencidos e o que vence em até 90 dias.</summary>
    public static List<ItemAviso> ItensSemana(JsonObject? estado, int hoje) => Itens(estado, hoje, NoResumo);

    private static DayOfWeek DiaDaSemana(int dia) => new DateOnly(1970, 1, 1).AddDays(dia).DayOfWeek;

    /// <summary>Quantos dias à frente o alerta cobre: sexta = até domingo (2); terça a quinta = só hoje (0);
    /// sábado e domingo = nenhum alerta (-1). Segunda tem o resumo semanal.</summary>
    public static int AlcanceAlerta(int hoje) => DiaDaSemana(hoje) switch
    {
        DayOfWeek.Friday => 2,
        DayOfWeek.Saturday or DayOfWeek.Sunday => -1,
        _ => 0,
    };

    /// <summary>Alerta do dia: o que vence hoje (na sexta, também no sábado e no domingo).</summary>
    public static List<ItemAviso> ItensAlerta(JsonObject? estado, int hoje)
    {
        var ate = AlcanceAlerta(hoje);
        return Itens(estado, hoje, d => d >= 0 && d <= ate);
    }

    /// <summary>O que sai hoje: na segunda, o resumo semanal; nos outros dias, o alerta.</summary>
    public static List<ItemAviso> ItensDoDia(JsonObject? estado, int hoje) => Segunda(hoje) ? ItensSemana(estado, hoje) : ItensAlerta(estado, hoje);

    /// <summary>Quando vence, em maiúsculas para o alerta: HOJE, NO SÁBADO, NO DOMINGO (ou a data).</summary>
    public static string Quando(ItemAviso i) => i.Dias == 0 ? "HOJE" : DiaDaSemana(i.Validade) switch
    {
        DayOfWeek.Saturday => "NO SÁBADO",
        DayOfWeek.Sunday => "NO DOMINGO",
        _ => "EM " + Data(i.Validade),
    };

    /// <summary>Itens de todos os colaboradores que passam no filtro (mais urgentes primeiro).</summary>
    private static List<ItemAviso> Itens(JsonObject? estado, int hoje, Func<int, bool> entra)
    {
        var pessoas = (estado?["people"] as JsonArray ?? []).OfType<JsonObject>()
            .GroupBy(p => Texto(p["id"])).ToDictionary(g => g.Key, g => g.First());
        var itens = new List<ItemAviso>();
        foreach (var c in (estado?["courses"] as JsonArray ?? []).OfType<JsonObject>())
        {
            if (!pessoas.TryGetValue(Texto(c["pid"]), out var p)) continue; // curso de colaborador removido
            if (c["valid"] is not JsonValue vv || !vv.TryGetValue(out double valid) || double.IsNaN(valid)) continue;
            var dias = (int)Math.Round(valid) - hoje;
            if (!entra(dias)) continue;
            itens.Add(new ItemAviso(Html.Desfazer(Texto(p["name"])), Texto(p["setor"]) is "null" ? "" : Texto(p["setor"]),
                Html.Desfazer(Texto(c["name"])), (int)Math.Round(valid), dias));
        }
        return [.. itens.OrderBy(i => i.Dias).ThenBy(i => i.Colaborador, StringComparer.Create(new("pt-BR"), true))];
    }

    /// <summary>Um e-mail por destinatário, com os itens dos setores que ele acompanha (quem está em "Todos" recebe tudo).</summary>
    public static List<MensagemAviso> Montar(List<ItemAviso> itens, DestinatariosAvisos d)
    {
        var por = new Dictionary<string, List<ItemAviso>>();
        void Add(string para, ItemAviso i)
        {
            if (!por.TryGetValue(para, out var l)) por[para] = l = [];
            if (!l.Contains(i)) l.Add(i);
        }
        foreach (var i in itens)
        {
            foreach (var t in d.Todos) Add(t, i);
            if (i.Setor.Length > 0 && d.Setores.TryGetValue(i.Setor, out var l)) foreach (var t in l) Add(t, i);
        }
        return [.. por.Where(kv => kv.Value.Count > 0).OrderBy(kv => kv.Key).Select(kv => new MensagemAviso(kv.Key, [.. itens.Where(kv.Value.Contains)]))];
    }

    /// <summary>Dia de hoje (dias desde 01/01/1970, como nas telas) no horário de Brasília.</summary>
    public static int Hoje(DateTimeOffset agora) =>
        (int)(DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(agora, Brasilia).DateTime).DayNumber - new DateOnly(1970, 1, 1).DayNumber);

    /// <summary>O que sai hoje (resumo, se for segunda; senão, alerta "Vence hoje").</summary>
    public List<MensagemAviso> PreviaDeHoje() =>
        Montar(ItensDoDia(_estado.Ler().Dados as JsonObject, Hoje(DateTimeOffset.UtcNow)), LerDestinatarios());

    /// <summary>Itens do resumo semanal com os dados de agora (envio de teste).</summary>
    public List<ItemAviso> ItensSemanaAgora(int hoje) => ItensSemana(_estado.Ler().Dados as JsonObject, hoje);

    /// <summary>O resumo da próxima segunda-feira, com os dados de agora.</summary>
    public List<MensagemAviso> PreviaSemanal(int segunda) =>
        Montar(ItensSemana(_estado.Ler().Dados as JsonObject, segunda), LerDestinatarios());

    /* ---------------- e-mail ---------------- */

    public static string Data(int dia) => new DateOnly(1970, 1, 1).AddDays(dia).ToString("dd/MM/yyyy");

    public static string Situacao(int dias) => dias switch
    {
        0 => "Vence hoje",
        1 => "Vence amanhã",
        > 1 => "Vence em " + dias + " dias",
        -1 => "Venceu ontem",
        _ => "Vencido há " + -dias + " dias",
    };

    /// <summary>Título do alerta para vários itens: HOJE, NO FIM DE SEMANA ou HOJE E NO FIM DE SEMANA (sexta).</summary>
    private static string QuandoVarios(List<ItemAviso> itens) =>
        itens.All(i => i.Dias == 0) ? "HOJE" : itens.All(i => i.Dias > 0) ? "NO FIM DE SEMANA" : "HOJE E NO FIM DE SEMANA";

    /// <summary>
    /// Assunto. <paramref name="alerta"/> = alerta "Vence hoje" (na sexta, também o fim de semana); senão, o resumo semanal.
    /// O que vence vai com ⚠️ e em maiúsculas, para chamar atenção na caixa de entrada.
    /// </summary>
    public static string Assunto(MensagemAviso m, int hoje, bool alerta)
    {
        if (alerta)
            return m.Itens.Count == 1
                ? "⚠️ VENCE " + Quando(m.Itens[0]) + ": " + m.Itens[0].Curso + " de " + m.Itens[0].Colaborador + " - " + Data(m.Itens[0].Validade)
                : "⚠️ VENCEM " + QuandoVarios(m.Itens) + ": " + m.Itens.Count + " cursos e exames - "
                    + (m.Itens.Max(i => i.Dias) > 0 ? Data(hoje) + " a " + Data(hoje + m.Itens.Max(i => i.Dias)) : Data(hoje));
        var venc = m.Itens.Count(i => i.Dias < 0);
        var hj = m.Itens.Count(i => i.Dias == 0);
        return (hj > 0 ? "⚠️ " : "") + "Resumo semanal de vencimentos - " + Data(hoje) + " (" + m.Itens.Count + (m.Itens.Count == 1 ? " item" : " itens")
            + (venc > 0 ? ", " + venc + (venc == 1 ? " vencido" : " vencidos") : "")
            + (hj > 0 ? ", " + hj + (hj == 1 ? " VENCE HOJE" : " VENCEM HOJE") : "") + ")";
    }

    private const string Vermelho = "#b42318";
    private const string FundoVermelho = "#fdecea";

    /// <summary>Faixa vermelha no topo do e-mail para o que vence hoje.</summary>
    private static string Faixa(string titulo, string texto) =>
        "<div style=\"background:" + FundoVermelho + ";border-left:6px solid #d92d20;border-radius:6px;padding:12px 16px;margin:0 0 14px\">"
        + "<div style=\"font-size:20px;font-weight:800;color:" + Vermelho + ";letter-spacing:.5px\">⚠️ " + titulo + "</div>"
        + "<div style=\"margin-top:4px\">" + texto + "</div></div>";

    public static string Corpo(MensagemAviso m, Func<string, string> nomeSetor, string? endereco, bool alerta)
    {
        static string E(string s) => WebUtility.HtmlEncode(s);
        var sb = new StringBuilder();
        sb.Append("<div style=\"font-family:Segoe UI,Arial,sans-serif;font-size:14px;color:#1e2228\">");
        var hoje = m.Itens.Where(i => i.Dias == 0).ToList();
        if (alerta)
        {
            var um = m.Itens.Count == 1;
            var quando = um ? Quando(m.Itens[0]) : QuandoVarios(m.Itens);
            var fds = m.Itens.Any(i => i.Dias > 0);
            sb.Append(Faixa((um ? "VENCE " : "VENCEM ") + quando,
                (um ? "O item abaixo vence " : "Os itens abaixo vencem ")
                + (fds ? (hoje.Count > 0 ? "hoje ou " : "") + "no fim de semana (até " + Data(m.Itens[0].Validade - m.Itens[0].Dias + 2) + ")" : "hoje, " + Data(m.Itens[0].Validade))
                + ". Providencie a renovação."));
        }
        else
        {
            if (hoje.Count > 0)
                sb.Append(Faixa((hoje.Count == 1 ? "1 ITEM VENCE" : hoje.Count + " ITENS VENCEM") + " HOJE", "Destacado" + (hoje.Count == 1 ? "" : "s") + " em vermelho na lista abaixo."));
            // Só a abertura e as tabelas (a data e o total já vão no assunto).
            sb.Append("<p style=\"margin:0 0 8px\">Olá, segue o resumo semanal dos cursos e exames já vencidos ou que vencem nos próximos ")
              .Append(JanelaSemanal).Append(" dias.</p>");
        }
        foreach (var g in m.Itens.GroupBy(i => i.Setor).OrderBy(g => nomeSetor(g.Key)))
        {
            sb.Append("<h3 style=\"color:#104a8c;margin:18px 0 6px\">").Append(E(nomeSetor(g.Key) is { Length: > 0 } n ? n : "Sem setor")).Append("</h3>");
            sb.Append("<table cellpadding=\"6\" cellspacing=\"0\" style=\"border-collapse:collapse;width:100%;max-width:760px\">");
            sb.Append("<tr style=\"background:#104a8c;color:#fff;text-align:left\"><th>Colaborador</th><th>Curso / exame</th><th>Validade</th><th>Situação</th></tr>");
            foreach (var i in g)
            {
                var cor = i.Dias <= 0 ? Vermelho : i.Dias <= 30 ? "#b06800" : "#1e2228";
                // destaque (fundo vermelho, situação em maiúsculas): o que vence hoje; no alerta de sexta, também o fim de semana
                var vh = i.Dias == 0 || (alerta && i.Dias > 0);
                sb.Append("<tr style=\"border-bottom:1px solid #e1e4e9").Append(vh ? ";background:" + FundoVermelho : "").Append("\"><td><b>").Append(E(i.Colaborador))
                  .Append("</b></td><td>").Append(E(i.Curso)).Append("</td><td>").Append(Data(i.Validade)).Append("</td><td style=\"color:").Append(cor)
                  .Append(vh ? ";font-weight:800\">⚠️ VENCE " + Quando(i) : ";font-weight:600\">" + Situacao(i.Dias)).Append("</td></tr>");
            }
            sb.Append("</table>");
        }
        if (!string.IsNullOrWhiteSpace(endereco))
            sb.Append("<p style=\"margin:18px 0 0\"><a href=\"").Append(E(endereco)).Append("\">Abrir o Gestão de Pessoas</a></p>");
        sb.Append("<p style=\"color:#6e7480;font-size:12px;margin:18px 0 0\">E-mail automático do TOVERI - Gestão de Pessoas. ")
          .Append("Contém dados de colaboradores (LGPD): não encaminhe para fora da empresa.</p></div>");
        return sb.ToString();
    }

    private static readonly Dictionary<string, string> NomesSetores = new()
    {
        ["ambiental"] = "Ambiental", ["administrativo"] = "Administrativo", ["manutencao"] = "Manutenção Offshore", ["qc"] = "QC", ["hse"] = "HSE", ["geologos"] = "Geólogos de Poço",
    };
    public static string NomeSetor(string chave) => NomesSetores.TryGetValue(chave, out var n) ? n : chave;

    /// <summary>Envia um e-mail pelo Graph, da caixa do remetente (fica nos Itens Enviados dela).</summary>
    public async Task Enviar(string para, string assunto, string html, CancellationToken parar)
    {
        var de = Remetente ?? throw new InvalidOperationException("Remetente dos avisos não configurado (Toveri:AvisosEmailRemetente).");
        var token = (await _credencial.GetTokenAsync(new TokenRequestContext(["https://graph.microsoft.com/.default"]), parar)).Token;
        var corpo = new JsonObject
        {
            ["message"] = new JsonObject
            {
                ["subject"] = assunto,
                ["body"] = new JsonObject { ["contentType"] = "HTML", ["content"] = html },
                ["toRecipients"] = new JsonArray(new JsonObject { ["emailAddress"] = new JsonObject { ["address"] = para } }),
            },
            ["saveToSentItems"] = true,
        };
        using var req = new HttpRequestMessage(HttpMethod.Post, "https://graph.microsoft.com/v1.0/users/" + Uri.EscapeDataString(de) + "/sendMail")
        {
            Content = new StringContent(corpo.ToJsonString(), Encoding.UTF8, "application/json"),
        };
        req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        using var r = await _http.SendAsync(req, parar);
        if (!r.IsSuccessStatusCode)
            throw new HttpRequestException("Graph " + (int)r.StatusCode + ": " + Encurtar(await r.Content.ReadAsStringAsync(parar)));
    }

    /* ---------------- rotina diária ---------------- */

    protected override async Task ExecuteAsync(CancellationToken parar)
    {
        if (Remetente is null) _log.LogWarning("Avisos por e-mail desligados: Toveri:AvisosEmailRemetente não configurado.");
        while (!parar.IsCancellationRequested)
        {
            try { await EnviarDoDia(DateTimeOffset.UtcNow, parar); }
            catch (Exception e) when (e is not OperationCanceledException) { _log.LogError(e, "Falha nos avisos por e-mail"); }
            await Task.Delay(TimeSpan.FromMinutes(10), parar).ContinueWith(_ => { }, TaskScheduler.Default);
        }
    }

    /// <summary>A partir da hora configurada, envia os e-mails do dia que ainda não saíram (até 5 tentativas cada):
    /// na segunda, o resumo semanal; nos outros dias, o alerta "Vence hoje" (só se algo vencer no dia).</summary>
    public async Task<int> EnviarDoDia(DateTimeOffset agora, CancellationToken parar)
    {
        if (Remetente is null || TimeZoneInfo.ConvertTime(agora, Brasilia).Hour < Hora) return 0;
        await _trava.WaitAsync(parar);
        try
        {
            var hoje = Hoje(agora);
            var dia = Data(hoje);
            var enviados = 0;
            foreach (var m in Montar(ItensDoDia(_estado.Ler().Dados as JsonObject, hoje), LerDestinatarios()))
            {
                var (situacao, tentativas) = Registro(dia, m.Para);
                if (situacao is "enviado" or "manual" || tentativas >= 5) continue; // "manual": já recebeu o resumo pelo botão hoje
                try
                {
                    var alerta = !Segunda(hoje);
                    await Enviar(m.Para, Assunto(m, hoje, alerta), Corpo(m, NomeSetor, EnderecoSistema, alerta), parar);
                    Registrar(dia, m.Para, m.Itens.Count, "enviado", null);
                    enviados++;
                }
                catch (Exception e) when (e is not OperationCanceledException)
                {
                    Registrar(dia, m.Para, m.Itens.Count, "erro", Encurtar(e.Message));
                    _log.LogWarning("Aviso por e-mail não enviado ({Erro})", Encurtar(e.Message));
                }
            }
            return enviados;
        }
        finally { _trava.Release(); }
    }

    /// <summary>
    /// Botão "Enviar resumo agora para todos" (reserva, se o envio automático falhar): manda na hora o resumo semanal,
    /// com os dados de agora, para todos os destinatários, cada um com os setores que acompanha. Fica registrado como
    /// "manual" (e na auditoria); quem recebeu não recebe de novo o automático do mesmo dia, porque o resumo já
    /// traz tudo o que o alerta traria.
    /// </summary>
    public async Task<(int Enviados, List<(string Para, string Erro)> Falhas, int Itens)> EnviarResumoAgora(string usuario, DateTimeOffset agora, CancellationToken parar)
    {
        if (Remetente is null) throw new InvalidOperationException("O remetente dos avisos ainda não foi configurado no servidor.");
        await _trava.WaitAsync(parar);
        try
        {
            var hoje = Hoje(agora);
            var dia = Data(hoje);
            var itens = ItensSemana(_estado.Ler().Dados as JsonObject, hoje);
            var msgs = Montar(itens, LerDestinatarios());
            var enviados = 0;
            var falhas = new List<(string, string)>();
            foreach (var m in msgs)
            {
                try
                {
                    await Enviar(m.Para, Assunto(m, hoje, false), Corpo(m, NomeSetor, EnderecoSistema, false), parar);
                    Registrar(dia, m.Para, m.Itens.Count, "manual", null);
                    enviados++;
                }
                catch (Exception e) when (e is not OperationCanceledException)
                {
                    falhas.Add((m.Para, Encurtar(e.Message)));
                }
            }
            _estado.Auditar(usuario, "enviou o resumo de vencimentos manualmente", new JsonObject
            {
                ["enviados"] = enviados, ["falhas"] = falhas.Count, ["itens"] = msgs.SelectMany(m => m.Itens).Distinct().Count(),
            });
            return (enviados, falhas, msgs.SelectMany(m => m.Itens).Distinct().Count());
        }
        finally { _trava.Release(); }
    }

    private (string? Situacao, int Tentativas) Registro(string dia, string para)
    {
        using var c = _estado.Conexao();
        using var cmd = c.CreateCommand();
        cmd.CommandText = "SELECT situacao, tentativas FROM avisos_envios WHERE dia=$d AND destinatario=$p";
        cmd.Parameters.AddWithValue("$d", dia);
        cmd.Parameters.AddWithValue("$p", para);
        using var r = cmd.ExecuteReader();
        return r.Read() ? (r.GetString(0), r.GetInt32(1)) : (null, 0);
    }

    private void Registrar(string dia, string para, int itens, string situacao, string? erro)
    {
        using var c = _estado.Conexao();
        using var cmd = c.CreateCommand();
        cmd.CommandText = """
            INSERT INTO avisos_envios(dia,destinatario,itens,situacao,tentativas,erro,atualizado_em) VALUES($d,$p,$i,$s,1,$e,$t)
            ON CONFLICT(dia,destinatario) DO UPDATE SET itens=excluded.itens, situacao=excluded.situacao,
              tentativas=avisos_envios.tentativas+1, erro=excluded.erro, atualizado_em=excluded.atualizado_em
            """;
        cmd.Parameters.AddWithValue("$d", dia);
        cmd.Parameters.AddWithValue("$p", para);
        cmd.Parameters.AddWithValue("$i", itens);
        cmd.Parameters.AddWithValue("$s", situacao);
        cmd.Parameters.AddWithValue("$e", (object?)erro ?? DBNull.Value);
        cmd.Parameters.AddWithValue("$t", DateTime.UtcNow.ToString("O"));
        cmd.ExecuteNonQuery();
    }

    /// <summary>Últimos envios (para a tela): dia, destinatário, itens, situação e erro.</summary>
    public JsonArray UltimosEnvios(int limite = 30)
    {
        using var c = _estado.Conexao();
        using var cmd = c.CreateCommand();
        cmd.CommandText = "SELECT dia,destinatario,itens,situacao,erro,atualizado_em FROM avisos_envios ORDER BY atualizado_em DESC LIMIT $l";
        cmd.Parameters.AddWithValue("$l", limite);
        using var r = cmd.ExecuteReader();
        var l = new JsonArray();
        while (r.Read())
            l.Add(new JsonObject
            {
                ["dia"] = r.GetString(0), ["para"] = r.GetString(1), ["itens"] = r.GetInt32(2), ["situacao"] = r.GetString(3),
                ["erro"] = r.IsDBNull(4) ? null : r.GetString(4), ["quando"] = r.IsDBNull(5) ? null : r.GetString(5),
            });
        return l;
    }

    /* ---------------- auxiliares ---------------- */

    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);
    private static bool EmailValido(string s) => Regex.IsMatch(s, @"^[a-z0-9._%+\-]+@[a-z0-9.\-]+\.[a-z]{2,}$");
    private static string Encurtar(string s) => s.Length > 300 ? s[..300] + "…" : s;

    private static string Texto(JsonNode? n) => n switch
    {
        null => "null",
        JsonValue v when v.TryGetValue(out string? s) => s,
        JsonValue v when v.TryGetValue(out double d) => d.ToString(System.Globalization.CultureInfo.InvariantCulture),
        _ => n.ToJsonString(),
    };

    private static TimeZoneInfo FusoBrasilia()
    {
        try { return TimeZoneInfo.FindSystemTimeZoneById("America/Sao_Paulo"); }
        catch (TimeZoneNotFoundException) { return TimeZoneInfo.CreateCustomTimeZone("BRT", TimeSpan.FromHours(-3), "Brasília", "Brasília"); }
    }

    /// <summary>As telas gravam textos com escape HTML (como o protótipo); aqui volta ao texto normal.</summary>
    private static class Html
    {
        public static string Desfazer(string s) => WebUtility.HtmlDecode(s);
    }
}
