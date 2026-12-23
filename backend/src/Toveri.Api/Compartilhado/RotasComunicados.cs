namespace Toveri.Api.Compartilhado;

/// <summary>
/// Rotas dos comunicados do Portal TOVERI (ver Comunicados.cs).
/// <list type="bullet">
/// <item><c>/api/comunicados</c>: tela Comunicados deste sistema, só Acesso total (cadastrar, editar, excluir, ver ciências).</item>
/// <item><c>/api/portal/comunicados</c>: o Portal TOVERI lê os avisos e registra a ciência de qualquer pessoa da TOVERI.
/// Fica fora do login deste sistema (o portal é outro site): quem chama se identifica com o token Microsoft
/// (ver IdentidadePortal) e só alcança estas duas rotas. Endereço do portal liberado em <c>Toveri:PortalOrigens</c>.</item>
/// </list>
/// </summary>
public static class RotasComunicados
{
    public const string PoliticaPortal = "portal";

    /// <summary>Sites que podem chamar /api/portal (CORS). Em desenvolvimento, também o portal local (localhost:5500).</summary>
    public static void AddPortalCors(this WebApplicationBuilder builder)
    {
        var origens = (builder.Configuration["Toveri:PortalOrigens"] ?? "")
            .Split([';', ',', ' ', '\n'], StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
            .Select(o => o.TrimEnd('/')).ToList();
        if (builder.Environment.IsDevelopment()) origens.AddRange(["http://localhost:5500", "http://127.0.0.1:5500"]);
        builder.Services.AddCors(o => o.AddPolicy(PoliticaPortal, p => p
            .WithOrigins([.. origens.Distinct()])
            .WithMethods("GET", "POST")
            .WithHeaders("Authorization", "Content-Type")
            .SetPreflightMaxAge(TimeSpan.FromHours(1))));
    }

    /// <summary>Corpo da tela Comunicados; null se não for um JSON válido (vira 400, nunca erro interno).</summary>
    private static async Task<EntradaComunicado?> LerEntrada(HttpContext ctx)
    {
        try { return await ctx.Request.ReadFromJsonAsync<EntradaComunicado>(); }
        catch (Exception x) when (x is System.Text.Json.JsonException or InvalidOperationException) { return null; }
    }

    public static void MapRotasComunicados(this WebApplication app)
    {
        var semPermissao = Results.Json(new { erro = "Só quem tem Acesso total cuida dos comunicados." }, statusCode: StatusCodes.Status403Forbidden);
        var naoEncontrado = Results.NotFound(new { erro = "Comunicado não encontrado." });

        // ---------------- tela Comunicados (login deste sistema, só Acesso total) ----------------
        var adm = app.MapGroup("/api/comunicados");
        adm.MapGet("", (HttpContext ctx, Comunicados c) =>
            ctx.Usuario().Admin ? Results.Json(new { comunicados = c.ListaAdmin(DateTimeOffset.UtcNow) }) : semPermissao);

        adm.MapPost("", async (HttpContext ctx, Comunicados c) =>
        {
            var u = ctx.Usuario();
            if (!u.Admin) return semPermissao;
            var e = await LerEntrada(ctx);
            if (e is null) return Results.BadRequest(new { erro = "Comunicado inválido." });
            var agora = DateTimeOffset.UtcNow;
            var (com, erro) = Comunicados.Validar(e, "0", u.Nome, agora);
            if (com is null) return Results.BadRequest(new { erro });
            return Results.Json(new { comunicado = c.Criar(com, u.Login, agora) });
        });

        adm.MapPut("/{id}", async (string id, HttpContext ctx, Comunicados c) =>
        {
            var u = ctx.Usuario();
            if (!u.Admin) return semPermissao;
            var antes = c.Obter(id);
            if (antes is null) return naoEncontrado;
            var e = await LerEntrada(ctx);
            if (e is null) return Results.BadRequest(new { erro = "Comunicado inválido." });
            var agora = DateTimeOffset.UtcNow;
            var (com, erro) = Comunicados.Validar(e, id, antes.Autor, agora);
            if (com is null) return Results.BadRequest(new { erro });
            return c.Atualizar(com, u.Login, agora) ? Results.Json(new { comunicado = com }) : naoEncontrado;
        });

        adm.MapDelete("/{id}", (string id, HttpContext ctx, Comunicados c) =>
        {
            var u = ctx.Usuario();
            if (!u.Admin) return semPermissao;
            return c.Excluir(id, u.Login, DateTimeOffset.UtcNow) ? Results.Json(new { ok = true }) : naoEncontrado;
        });

        adm.MapGet("/{id}/ciencias", (string id, HttpContext ctx, Comunicados c) =>
        {
            if (!ctx.Usuario().Admin) return semPermissao;
            var com = c.Obter(id);
            return com is null ? naoEncontrado : Results.Json(new { comunicado = com, ciencias = c.Ciencias(id) });
        });

        // ---------------- Portal TOVERI (token Microsoft da pessoa) ----------------
        var portal = app.MapGroup("/api/portal/comunicados").RequireCors(PoliticaPortal);
        var semLogin = Results.Json(new { erro = "Entre com a sua conta Microsoft da TOVERI." }, statusCode: StatusCodes.Status401Unauthorized);

        portal.MapGet("", async (HttpContext ctx, Comunicados c, IdentidadePortal ip, IConfiguration cfg) =>
        {
            var p = await ip.Verificar(ctx.Request.Headers.Authorization, ctx.RequestAborted);
            if (p is null) return semLogin;
            var agora = DateTimeOffset.UtcNow;
            ctx.Response.Headers.CacheControl = "no-store";
            return Results.Json(new
            {
                comunicados = c.Todos().Where(x => Comunicados.NoPortal(x, agora)),
                ciencias = c.CienciasDe(p.Email),
                // quem tem Acesso total vê no portal o atalho para a tela Comunicados
                gerencia = LoginMicrosoft.AdminRH(cfg, p.Email),
            });
        });

        portal.MapPost("/{id}/ciencia", async (string id, HttpContext ctx, Comunicados c, IdentidadePortal ip) =>
        {
            var p = await ip.Verificar(ctx.Request.Headers.Authorization, ctx.RequestAborted);
            if (p is null) return semLogin;
            var erro = c.RegistrarCiencia(id, p.Email, p.Nome, DateTimeOffset.UtcNow);
            return erro is null ? Results.Json(new { ok = true }) : Results.BadRequest(new { erro });
        });
    }
}
