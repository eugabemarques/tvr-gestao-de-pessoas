using System.Text.Json.Nodes;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging.Abstractions;
using Toveri.Api.Compartilhado;

namespace Toveri.Testes;

public class AvisosEmailTests
{
    private const int Hoje = 20000; // sexta-feira, 04/10/2024
    private const int Segunda = Hoje + 3;

    [Fact]
    public void Resumo_semanal_na_segunda_feira()
    {
        Assert.False(AvisosEmail.Segunda(Hoje));
        Assert.True(AvisosEmail.Segunda(Segunda));
        Assert.Equal(DayOfWeek.Monday, new DateOnly(1970, 1, 1).AddDays(Segunda).DayOfWeek);
        Assert.Equal(Segunda, AvisosEmail.ProximaSegunda(Hoje));
        Assert.Equal(Segunda, AvisosEmail.ProximaSegunda(Segunda)); // hoje é segunda: é hoje
    }

    [Theory]
    [InlineData(91, false)]
    [InlineData(90, true)]
    [InlineData(45, true)]
    [InlineData(0, true)]
    [InlineData(-1, true)]
    [InlineData(-400, true)]
    public void Resumo_traz_vencidos_e_o_que_vence_em_ate_90_dias(int dias, bool entra) =>
        Assert.Equal(entra, AvisosEmail.NoResumo(dias));

    private static JsonObject Estado() => JsonNode.Parse($$"""
        {"people":[
            {"id":1,"name":"Ana Fict&iacute;cia","setor":"ambiental"},
            {"id":2,"name":"Bruno Fictício","setor":"qc"},
            {"id":3,"name":"Caio Fictício"}],
         "courses":[
            {"pid":1,"name":"CBSP","valid":{{Hoje + 30}}},
            {"pid":1,"name":"ASO","valid":{{Hoje + 29}}},
            {"pid":2,"name":"Norueguês / OEUK / ENG1","valid":{{Hoje - 1}}},
            {"pid":3,"name":"HUET","valid":{{Hoje}}},
            {"pid":9,"name":"Removido","valid":{{Hoje}}}]}
        """)!.AsObject();

    [Fact]
    public void Fora_da_segunda_so_sai_o_que_vence()
    {
        var itens = AvisosEmail.ItensDoDia(Estado(), Hoje);
        Assert.Equal(["Caio Fictício"], itens.Select(i => i.Colaborador)); // HUET vence hoje; o removido não entra
        Assert.Equal([0], itens.Select(i => i.Dias));
    }

    private static JsonObject EstadoSemana() => JsonNode.Parse($$"""
        {"people":[{"id":1,"name":"Ana","setor":"qc"}],
         "courses":[
            {"pid":1,"name":"Quinta","valid":{{Hoje - 1}}},
            {"pid":1,"name":"Sexta","valid":{{Hoje}}},
            {"pid":1,"name":"Sábado","valid":{{Hoje + 1}}},
            {"pid":1,"name":"Domingo","valid":{{Hoje + 2}}},
            {"pid":1,"name":"Segunda","valid":{{Hoje + 3}}},
            {"pid":1,"name":"Terça","valid":{{Hoje + 4}}}]}
        """)!.AsObject();

    [Fact]
    public void Sexta_junta_o_fim_de_semana_e_sabado_e_domingo_nao_enviam()
    {
        string[] Cursos(int dia) => [.. AvisosEmail.ItensDoDia(EstadoSemana(), dia).Select(i => i.Curso)];
        Assert.Equal(["Quinta"], Cursos(Hoje - 1)); // quinta: só o que vence no dia
        Assert.Equal(["Sexta", "Sábado", "Domingo"], Cursos(Hoje)); // sexta: hoje + sábado + domingo
        Assert.Empty(Cursos(Hoje + 1)); // sábado: nada
        Assert.Empty(Cursos(Hoje + 2)); // domingo: nada
        Assert.Contains("Segunda", Cursos(Hoje + 3)); // segunda: resumo semanal
        Assert.Equal(["Terça"], Cursos(Hoje + 4));
    }

    [Fact]
    public void Alerta_de_sexta_com_o_fim_de_semana()
    {
        var sab = new ItemAviso("Ana", "qc", "CBSP", Hoje + 1, 1);
        Assert.Equal("⚠️ VENCE NO SÁBADO: CBSP de Ana - 05/10/2024", AvisosEmail.Assunto(new("rh@x.com", [sab]), Hoje, true));
        var m = new MensagemAviso("rh@x.com", [new ItemAviso("Bia", "qc", "ASO", Hoje, 0), sab, new ItemAviso("Caio", "qc", "HUET", Hoje + 2, 2)]);
        Assert.Equal("⚠️ VENCEM HOJE E NO FIM DE SEMANA: 3 cursos e exames - 04/10/2024 a 06/10/2024", AvisosEmail.Assunto(m, Hoje, true));
        var html = AvisosEmail.Corpo(m, AvisosEmail.NomeSetor, null, true);
        Assert.Contains("⚠️ VENCEM HOJE E NO FIM DE SEMANA</div>", html);
        Assert.Contains("Os itens abaixo vencem hoje ou no fim de semana (até 06/10/2024). Providencie a renovação.", html);
        Assert.Contains("⚠️ VENCE HOJE</td>", html);
        Assert.Contains("⚠️ VENCE NO SÁBADO</td>", html);
        Assert.Contains("⚠️ VENCE NO DOMINGO</td>", html);
        var fds = new MensagemAviso("rh@x.com", [sab, new ItemAviso("Caio", "qc", "HUET", Hoje + 2, 2)]);
        Assert.StartsWith("⚠️ VENCEM NO FIM DE SEMANA: 2 cursos", AvisosEmail.Assunto(fds, Hoje, true));
    }

    [Fact]
    public void Na_segunda_sai_o_resumo_com_vencidos_e_proximos_90_dias()
    {
        var itens = AvisosEmail.ItensDoDia(Estado(), Segunda);
        Assert.Equal(["Bruno Fictício", "Caio Fictício", "Ana Fictícia", "Ana Fictícia"], itens.Select(i => i.Colaborador));
        Assert.Equal([-4, -3, 26, 27], itens.Select(i => i.Dias));
        Assert.Equal("qc", itens[0].Setor);
        Assert.Equal("", itens[1].Setor);
        Assert.Equal(itens, AvisosEmail.ItensSemana(Estado(), Segunda));
    }

    [Fact]
    public void Cada_destinatario_recebe_um_email_com_os_setores_que_acompanha()
    {
        var itens = AvisosEmail.ItensSemana(Estado(), Hoje);
        var d = new DestinatariosAvisos(["rh@x.com"], new() { ["ambiental"] = ["amb@x.com"], ["qc"] = ["qc@x.com", "amb@x.com"], ["hse"] = ["hse@x.com"] });
        var m = AvisosEmail.Montar(itens, d).ToDictionary(x => x.Para, x => x.Itens.Select(i => i.Colaborador).ToList());
        Assert.Equal(["amb@x.com", "qc@x.com", "rh@x.com"], m.Keys.Order());
        Assert.Equal(4, m["rh@x.com"].Count); // todos os setores, inclusive quem não tem setor
        Assert.Equal(["Bruno Fictício", "Ana Fictícia", "Ana Fictícia"], m["amb@x.com"]); // ambiental + qc
        Assert.Equal(["Bruno Fictício"], m["qc@x.com"]);
        Assert.False(m.ContainsKey("hse@x.com")); // nada no setor hoje: não recebe e-mail
    }

    [Fact]
    public void Hoje_no_horario_de_Brasilia()
    {
        // 02:00 UTC de 02/12 ainda é 01/12 em Brasília (UTC−3)
        var utc = new DateTimeOffset(2026, 12, 2, 2, 0, 0, TimeSpan.Zero);
        Assert.Equal("01/12/2026", AvisosEmail.Data(AvisosEmail.Hoje(utc)));
    }

    [Fact]
    public void Assunto_e_corpo_do_resumo_semanal()
    {
        var m = new MensagemAviso("rh@x.com", [new ItemAviso("Ana <b>", "ambiental", "CBSP", Hoje - 1, -1), new ItemAviso("Bia", "qc", "ASO", Hoje + 7, 7)]);
        Assert.Equal("Resumo semanal de vencimentos - 04/10/2024 (2 itens, 1 vencido)", AvisosEmail.Assunto(m, Hoje, false));
        var html = AvisosEmail.Corpo(m, AvisosEmail.NomeSetor, "https://exemplo", false);
        Assert.Contains("Ana &lt;b&gt;", html); // texto escapado
        Assert.Contains("Venceu ontem", html);
        Assert.StartsWith("<div style=\"font-family:Segoe UI,Arial,sans-serif;font-size:14px;color:#1e2228\"><p style=\"margin:0 0 8px\">Olá, segue o resumo semanal", html);
        Assert.DoesNotContain("<h2", html); // sem título: a abertura vai direto para as tabelas
        Assert.DoesNotContain("HOJE", html); // nada vence hoje: sem faixa vermelha
        Assert.Contains("Vence em 7 dias", html);
        Assert.Contains(">QC<", html);
    }

    [Fact]
    public void Resumo_destaca_o_que_vence_na_propria_segunda()
    {
        var m = new MensagemAviso("rh@x.com", [new ItemAviso("Ana", "ambiental", "CBSP", Segunda, 0), new ItemAviso("Bia", "qc", "ASO", Segunda + 7, 7)]);
        Assert.Equal("⚠️ Resumo semanal de vencimentos - 07/10/2024 (2 itens, 1 VENCE HOJE)", AvisosEmail.Assunto(m, Segunda, false));
        var html = AvisosEmail.Corpo(m, AvisosEmail.NomeSetor, null, false);
        Assert.Contains("⚠️ 1 ITEM VENCE HOJE", html); // faixa vermelha no topo
        Assert.Contains("⚠️ VENCE HOJE</td>", html); // e a linha destacada
        Assert.Contains("background:#fdecea\"><td><b>Ana", html);
    }

    [Fact]
    public void Alerta_vence_hoje_chama_atencao_no_assunto_e_no_topo()
    {
        var um = new MensagemAviso("rh@x.com", [new ItemAviso("Ana", "ambiental", "CBSP", Hoje, 0)]);
        Assert.Equal("⚠️ VENCE HOJE: CBSP de Ana - 04/10/2024", AvisosEmail.Assunto(um, Hoje, true));
        var html = AvisosEmail.Corpo(um, AvisosEmail.NomeSetor, null, true);
        Assert.Contains("⚠️ VENCE HOJE</div>", html);
        Assert.Contains("O item abaixo vence hoje, 04/10/2024. Providencie a renovação.", html);
        Assert.DoesNotContain("resumo semanal", html);
        var dois = new MensagemAviso("rh@x.com", [.. um.Itens, new ItemAviso("Bia", "qc", "ASO", Hoje, 0)]);
        Assert.Equal("⚠️ VENCEM HOJE: 2 cursos e exames - 04/10/2024", AvisosEmail.Assunto(dois, Hoje, true));
        Assert.Contains("Os itens abaixo vencem hoje", AvisosEmail.Corpo(dois, AvisosEmail.NomeSetor, null, true));
    }

    [Fact]
    public async Task So_aceita_emails_da_empresa_e_grava_limpo()
    {
        var pasta = Path.Combine(Path.GetTempPath(), "toveri-avisos-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(pasta);
        try
        {
            var e = new EstadoCompartilhado(pasta);
            var cfg = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?> { ["Toveri:AvisosEmailDominio"] = "empresa.com" }).Build();
            var a = new AvisosEmail(e, cfg, NullLogger<AvisosEmail>.Instance);
            var (_, erro) = a.Validar(new(["a@empresa.com", "b@gmail.com"], []));
            Assert.Contains("b@gmail.com", erro);
            var (limpo, _) = a.Validar(new([" A@Empresa.com ", "a@empresa.com", ""], new() { ["qc"] = ["q@empresa.com"] }));
            Assert.Equal(["a@empresa.com"], limpo!.Todos);
            a.GravarDestinatarios(limpo, "adm@empresa.com");
            Assert.Equal(["q@empresa.com"], a.LerDestinatarios().Setores["qc"]);
            Assert.Null(a.Remetente); // sem remetente: nada é enviado
            Assert.Equal(10, a.Hora); // envio a partir das 10h
            Assert.Equal(0, await a.EnviarDoDia(DateTimeOffset.UtcNow, default));
            await Assert.ThrowsAsync<InvalidOperationException>(() => a.EnviarResumoAgora("adm@empresa.com", DateTimeOffset.UtcNow, default)); // botão também exige remetente
        }
        finally
        {
            Microsoft.Data.Sqlite.SqliteConnection.ClearAllPools();
            try { Directory.Delete(pasta, true); } catch (IOException) { }
        }
    }
}
