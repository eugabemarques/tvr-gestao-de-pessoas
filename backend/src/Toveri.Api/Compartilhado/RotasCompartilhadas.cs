using System.Text.Json.Nodes;

namespace Toveri.Api.Compartilhado;

/// <summary>
/// Usuário do sistema. <c>Admin</c> = Acesso total (exclui dados); sem ele, Edição, sem exclusão.
/// <c>CorrigeEmbarques</c> = corrige ou apaga embarques já registrados (lista própria, <c>Toveri:CorrecaoEmbarques</c>).
/// </summary>
public sealed record UsuarioToveri(string Login, string Nome, bool Admin = false, bool CorrigeEmbarques = false);

/// <summary>
/// Quem está usando: a conta Microsoft que entrou (cookie de sessão do próprio sistema, ver LoginMicrosoft),
/// desde que o e-mail esteja na lista liberada. Em desenvolvimento, sem login configurado, usa <c>Toveri:UsuarioDev</c>
/// (Acesso total e correção de embarques, a não ser que <c>Toveri:UsuarioDevAdmin</c> seja false, para testar o perfil Edição, sem exclusão).
/// </summary>
public static class Identidade
{
    public enum Situacao { SemLogin, SemAcesso, Liberado }

    public static (Situacao, UsuarioToveri?) Atual(HttpContext ctx, IConfiguration cfg, IHostEnvironment env)
    {
        if (ctx.User.Identity?.IsAuthenticated == true)
        {
            var email = LoginMicrosoft.Email(ctx.User);
            if (email is null) return (Situacao.SemAcesso, new UsuarioToveri("?", "?"));
            var u = new UsuarioToveri(email, ctx.User.FindFirst("name")?.Value ?? email, LoginMicrosoft.AdminRH(cfg, email), LoginMicrosoft.CorrigeEmbarques(cfg, email));
            return (LoginMicrosoft.Liberado(cfg, email) ? Situacao.Liberado : Situacao.SemAcesso, u);
        }
        var dev = cfg["Toveri:UsuarioDev"];
        if (env.IsDevelopment() && !string.IsNullOrWhiteSpace(dev) && !LoginMicrosoft.LoginConfigurado(cfg))
        {
            var total = !string.Equals(cfg["Toveri:UsuarioDevAdmin"], "false", StringComparison.OrdinalIgnoreCase);
            return (Situacao.Liberado, new UsuarioToveri(dev, dev, total, total));
        }
        return (Situacao.SemLogin, null);
    }
}

public static class RotasCompartilhadas
{
    private const string ChaveUsuario = "toveri.usuario";

    public static UsuarioToveri Usuario(this HttpContext ctx) => (UsuarioToveri)ctx.Items[ChaveUsuario]!;

    private static bool Publico(PathString p) =>
        p.StartsWithSegments("/api/saude") || p.StartsWithSegments("/api/portal") || p.StartsWithSegments("/entrar") || p.StartsWithSegments("/auth")
        || p.StartsWithSegments("/login") || p == "/logo-cor.png" || p == "/logo-branca.png";

    /// <summary>
    /// Tudo exige login e acesso liberado, menos a tela de entrada, /api/saude e /api/portal (o Portal TOVERI,
    /// que confere o token Microsoft de quem chama em cada rota: ver RotasComunicados e IdentidadePortal).
    /// Na API: 401 sem login, 403 sem acesso, e o cabeçalho X-Toveri nas escritas (proteção contra CSRF).
    /// </summary>
    public static IApplicationBuilder UseProtecaoDaApi(this IApplicationBuilder app) => app.Use(async (ctx, next) =>
    {
        ctx.Response.Headers.XContentTypeOptions = "nosniff";
        ctx.Response.Headers["Referrer-Policy"] = "same-origin";
        ctx.Response.Headers.XFrameOptions = "DENY";
        var caminho = ctx.Request.Path;
        if (Publico(caminho)) { await next(); return; }

        var cfg = ctx.RequestServices.GetRequiredService<IConfiguration>();
        var env = ctx.RequestServices.GetRequiredService<IHostEnvironment>();
        var (situacao, u) = Identidade.Atual(ctx, cfg, env);
        var ehApi = caminho.StartsWithSegments("/api");
        if (situacao == Identidade.Situacao.SemLogin)
        {
            if (ehApi)
            {
                ctx.Response.StatusCode = StatusCodes.Status401Unauthorized;
                await ctx.Response.WriteAsJsonAsync(new { erro = "Faça login para continuar." });
            }
            else ctx.Response.Redirect("/entrar");
            return;
        }
        if (situacao == Identidade.Situacao.SemAcesso)
        {
            if (ehApi)
            {
                ctx.Response.StatusCode = StatusCodes.Status403Forbidden;
                await ctx.Response.WriteAsJsonAsync(new { erro = "Seu acesso ainda não foi liberado." });
            }
            else await LoginMicrosoft.PaginaSemAcesso(u!.Login).ExecuteAsync(ctx);
            return;
        }
        if (ehApi && !HttpMethods.IsGet(ctx.Request.Method) && !HttpMethods.IsHead(ctx.Request.Method)
            && ctx.Request.Headers["X-Toveri"] != "1")
        {
            ctx.Response.StatusCode = StatusCodes.Status403Forbidden;
            await ctx.Response.WriteAsJsonAsync(new { erro = "Requisição não permitida." });
            return;
        }
        ctx.Items[ChaveUsuario] = u;
        await next();
    });


    public static void MapRotasCompartilhadas(this WebApplication app)
    {
        var api = app.MapGroup("/api");

        api.MapGet("/me", (HttpContext ctx) =>
        {
            var u = ctx.Usuario();
            return Results.Ok(new { login = u.Login, nome = u.Nome, admin = u.Admin, corrigeEmbarques = u.CorrigeEmbarques });
        });

        api.MapGet("/estado", (EstadoCompartilhado e) =>
        {
            var (dados, versao) = e.Ler();
            return Results.Json(new JsonObject { ["versao"] = versao, ["dados"] = dados });
        });

        api.MapGet("/sharepoint", (EnvioSharePoint sp) => Results.Json(sp.Situacao()));

        api.MapGet("/estado/versao", (EstadoCompartilhado e) => Results.Ok(new { versao = e.Versao() }));

        api.MapPost("/estado/patch", async (HttpContext ctx, EstadoCompartilhado e, EnvioSharePoint sp) =>
        {
            var corpo = await JsonNode.ParseAsync(ctx.Request.Body);
            if (corpo?["patch"] is not JsonArray ops)
                return Results.BadRequest(new { erro = "Alteração inválida." });
            if (ops.Count > 5000)
                return Results.Json(new { erro = "Alteração grande demais." }, statusCode: StatusCodes.Status413PayloadTooLarge);
            var (dados, versao, bloqueadas) = await e.GravarPatch(ops, ctx.Usuario().Login, ctx.Usuario().Admin, ctx.Usuario().CorrigeEmbarques);
            // Copia para a pasta do RH no SharePoint as fichas e anexos de quem foi alterado.
            var ids = ops.OfType<JsonObject>().Where(o => o["c"]?.ToString() == "people" && o["v"] is not null)
                .Select(o => o["k"]?.ToString()).ToHashSet();
            if (ids.Count > 0)
                sp.Agendar((dados["people"] as JsonArray ?? []).Where(p => ids.Contains(p?["id"]?.ToString())));
            var resp = new JsonObject { ["versao"] = versao, ["dados"] = dados };
            if (bloqueadas > 0) resp["bloqueado"] = bloqueadas;
            return Results.Json(resp);
        });

        api.MapPost("/arquivos", async (HttpContext ctx, EstadoCompartilhado e) =>
        {
            if (!ctx.Request.HasFormContentType)
                return Results.BadRequest(new { erro = "Envie o arquivo." });
            var form = await ctx.Request.ReadFormAsync();
            var arquivo = form.Files["arquivo"];
            if (arquivo is null)
                return Results.BadRequest(new { erro = "Envie o arquivo." });
            try { return Results.Json(await e.SalvarArquivo(arquivo, ctx.Usuario().Login)); }
            catch (ArgumentException ex) { return Results.BadRequest(new { erro = ex.Message }); }
        }).DisableAntiforgery();

        // Leitura do documento com IA (ver LeituraIA). 503 quando não configurada: a tela usa o leitor do navegador.
        api.MapPost("/ler-documento", async (HttpContext ctx, IConfiguration cfg, EstadoCompartilhado e, ILoggerFactory lf) =>
        {
            if (!LeituraIA.Configurada(cfg))
                return Results.Json(new { erro = "Leitura com IA não configurada." }, statusCode: StatusCodes.Status503ServiceUnavailable);
            if (!ctx.Request.HasFormContentType)
                return Results.BadRequest(new { erro = "Envie o arquivo." });
            var form = await ctx.Request.ReadFormAsync();
            var arquivo = form.Files["arquivo"];
            if (arquivo is null || arquivo.Length == 0)
                return Results.BadRequest(new { erro = "Envie o arquivo." });
            if (arquivo.Length > LeituraIA.MaxBytes)
                return Results.BadRequest(new { erro = "Arquivo grande demais para a leitura automática." });
            var tipo = LeituraIA.TipoDoArquivo(arquivo.FileName);
            if (tipo is null)
                return Results.BadRequest(new { erro = "Tipo de arquivo não lido automaticamente." });
            using var ms = new MemoryStream();
            await arquivo.CopyToAsync(ms);
            var campo = form["campo"].ToString();
            try
            {
                var (r, uso) = await LeituraIA.Ler(cfg, ms.ToArray(), tipo, campo, ctx.RequestAborted);
                // tokens e custo de cada leitura ficam na auditoria: é deles que sai o contador de gasto do Painel
                e.Auditar(ctx.Usuario().Login, LeituraIA.AcaoAuditoria, new JsonObject
                {
                    ["arquivo"] = arquivo.FileName, ["campo"] = campo,
                    ["modelo"] = uso.Modelo, ["entrada"] = uso.Entrada, ["saida"] = uso.Saida, ["custo"] = Math.Round(uso.Custo, 6),
                });
                return Results.Json(r);
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                lf.CreateLogger("LeituraIA").LogWarning(ex, "Falha na leitura com IA");
                return Results.Json(new { erro = "Não foi possível ler com IA." }, statusCode: StatusCodes.Status502BadGateway);
            }
        }).DisableAntiforgery();

        // Gasto da leitura com IA (só Acesso total; não aparece mais nas telas).
        api.MapGet("/ia/gasto", (HttpContext ctx, IConfiguration cfg, EstadoCompartilhado e) =>
        {
            if (!ctx.Usuario().Admin) return Results.Json(new { erro = "Só quem tem Acesso total vê o gasto." }, statusCode: StatusCodes.Status403Forbidden);
            using var c = e.Conexao();
            return Results.Json(new { configurada = LeituraIA.Configurada(cfg), gasto = LeituraIA.Gasto(c, DateTime.UtcNow) });
        });

        // Avisos de vencimento por e-mail (ver AvisosEmail.cs): destinatários por setor, prévia do que sai hoje,
        // prévia do próximo resumo semanal (segunda-feira) e últimos envios.
        // Só Acesso total.
        var semPermissao = Results.Json(new { erro = "Só quem tem Acesso total configura os avisos por e-mail." }, statusCode: StatusCodes.Status403Forbidden);
        api.MapGet("/avisos-email", (HttpContext ctx, AvisosEmail a) =>
        {
            if (!ctx.Usuario().Admin) return semPermissao;
            var hoje = AvisosEmail.Hoje(DateTimeOffset.UtcNow);
            var segunda = AvisosEmail.ProximaSegunda(hoje);
            static object Previa(List<MensagemAviso> l) => l.Select(m => new { para = m.Para, itens = m.Itens.Select(i => new { colaborador = i.Colaborador, setor = i.Setor, curso = i.Curso, validade = AvisosEmail.Data(i.Validade), situacao = AvisosEmail.Situacao(i.Dias) }) });
            return Results.Json(new
            {
                remetente = a.Remetente,
                hora = a.Hora,
                dominio = a.Dominio,
                destinatarios = a.LerDestinatarios(),
                hoje = AvisosEmail.Data(hoje),
                hojeSegunda = AvisosEmail.Segunda(hoje),
                previa = Previa(a.PreviaDeHoje()),
                semanal = AvisosEmail.Data(segunda),
                previaSemanal = Previa(a.PreviaSemanal(segunda)),
                envios = a.UltimosEnvios(),
            });
        });
        api.MapPut("/avisos-email", async (HttpContext ctx, AvisosEmail a) =>
        {
            if (!ctx.Usuario().Admin) return semPermissao;
            var d = await ctx.Request.ReadFromJsonAsync<DestinatariosAvisos>();
            if (d is null) return Results.BadRequest(new { erro = "Lista inválida." });
            var (limpo, erro) = a.Validar(d);
            if (limpo is null) return Results.BadRequest(new { erro });
            a.GravarDestinatarios(limpo, ctx.Usuario().Login);
            return Results.Json(new { destinatarios = limpo });
        });
        // Manda para quem está usando o resumo semanal com os dados de hoje e TODOS os itens (confere o envio sem incomodar ninguém).
        api.MapPost("/avisos-email/teste", async (HttpContext ctx, AvisosEmail a) =>
        {
            if (!ctx.Usuario().Admin) return semPermissao;
            if (a.Remetente is null) return Results.BadRequest(new { erro = "O remetente dos avisos ainda não foi configurado no servidor." });
            var hoje = AvisosEmail.Hoje(DateTimeOffset.UtcNow);
            var itens = a.ItensSemanaAgora(hoje);
            var m = new MensagemAviso(ctx.Usuario().Login, itens);
            try
            {
                await a.Enviar(m.Para, "[Teste] " + AvisosEmail.Assunto(m, hoje, false), AvisosEmail.Corpo(m, AvisosEmail.NomeSetor, a.EnderecoSistema, false), ctx.RequestAborted);
                return Results.Json(new { enviado = m.Para, itens = itens.Count });
            }
            catch (Exception e) when (e is HttpRequestException or Azure.Identity.AuthenticationFailedException or Azure.Identity.CredentialUnavailableException)
            {
                return Results.Json(new { erro = "O Microsoft 365 recusou o envio: " + e.Message }, statusCode: StatusCodes.Status502BadGateway);
            }
        });

        // Reserva do envio automático: manda agora o resumo semanal (dados de hoje) para todos os destinatários.
        api.MapPost("/avisos-email/enviar-agora", async (HttpContext ctx, AvisosEmail a) =>
        {
            if (!ctx.Usuario().Admin) return semPermissao;
            if (a.Remetente is null) return Results.BadRequest(new { erro = "O remetente dos avisos ainda não foi configurado no servidor." });
            if (a.PreviaSemanal(AvisosEmail.Hoje(DateTimeOffset.UtcNow)).Count == 0)
                return Results.BadRequest(new { erro = "Nada para enviar: nenhum curso vencido ou vencendo em 90 dias (ou ninguém cadastrado para os setores com vencimento)." });
            var (enviados, falhas, itens) = await a.EnviarResumoAgora(ctx.Usuario().Login, DateTimeOffset.UtcNow, ctx.RequestAborted);
            return Results.Json(new { enviados, itens, falhas = falhas.Select(f => new { para = f.Para, erro = f.Erro }) });
        });

        api.MapGet("/arquivos/{fid}", (string fid, HttpContext ctx, EstadoCompartilhado e) =>
        {
            var a = e.Arquivo(fid);
            if (a is null) return Results.NotFound(new { erro = "Arquivo não encontrado." });
            e.Auditar(ctx.Usuario().Login, "abriu arquivo", new JsonObject { ["arquivo"] = a.Value.Nome, ["fid"] = fid });
            // O tipo vem da extensão (já validada no envio), nunca do que o navegador declarou.
            var tipo = Path.GetExtension(a.Value.Nome).ToLowerInvariant() switch
            {
                ".pdf" => "application/pdf",
                ".png" => "image/png",
                ".jpg" or ".jpeg" => "image/jpeg",
                ".webp" => "image/webp",
                _ => "application/octet-stream",
            };
            return Results.File(a.Value.Caminho, tipo, a.Value.Nome);
        });

        // Compatibilidade com as telas do protótipo (a saída de verdade é /auth/sair).
        api.MapPost("/logout", async (HttpContext ctx) =>
        {
            await Microsoft.AspNetCore.Authentication.AuthenticationHttpContextExtensions.SignOutAsync(ctx,
                Microsoft.AspNetCore.Authentication.Cookies.CookieAuthenticationDefaults.AuthenticationScheme);
            return Results.Ok(new { ok = true });
        });
    }
}
