using System.Text.Json.Nodes;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging.Abstractions;
using Toveri.Api.Compartilhado;

namespace Toveri.Testes;

public class AvisosEmailTests
{
    private const int Hoje = 20000;

    [Theory]
    [InlineData(90, true)]
    [InlineData(89, false)]
    [InlineData(60, true)]
    [InlineData(30, true)]
    [InlineData(15, true)]
    [InlineData(7, true)]
    [InlineData(1, false)]
    [InlineData(0, true)]
    [InlineData(-1, true)]
    [InlineData(-2, false)]
    [InlineData(-8, true)]
    [InlineData(-15, true)]
    [InlineData(91, false)]
    public void Marcos_90_60_30_15_7_no_dia_e_toda_semana_depois_de_vencido(int dias, bool avisa) =>
        Assert.Equal(avisa, AvisosEmail.EmMarco(dias));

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
    public void Itens_do_dia_so_nos_marcos_e_de_quem_ainda_esta_cadastrado()
    {
        var itens = AvisosEmail.ItensDoDia(Estado(), Hoje);
        Assert.Equal(["Bruno Fictício", "Caio Fictício", "Ana Fictícia"], itens.Select(i => i.Colaborador));
        Assert.Equal([-1, 0, 30], itens.Select(i => i.Dias));
        Assert.Equal("qc", itens[0].Setor);
        Assert.Equal("", itens[1].Setor);
    }

    [Fact]
    public void Cada_destinatario_recebe_um_email_com_os_setores_que_acompanha()
    {
        var itens = AvisosEmail.ItensDoDia(Estado(), Hoje);
        var d = new DestinatariosAvisos(["rh@x.com"], new() { ["ambiental"] = ["amb@x.com"], ["qc"] = ["qc@x.com", "amb@x.com"], ["hse"] = ["hse@x.com"] });
        var m = AvisosEmail.Montar(itens, d).ToDictionary(x => x.Para, x => x.Itens.Select(i => i.Colaborador).ToList());
        Assert.Equal(["amb@x.com", "qc@x.com", "rh@x.com"], m.Keys.Order());
        Assert.Equal(3, m["rh@x.com"].Count); // todos os setores, inclusive quem não tem setor
        Assert.Equal(["Bruno Fictício", "Ana Fictícia"], m["amb@x.com"]); // ambiental + qc, sem repetir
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
    public void Assunto_e_corpo_do_email()
    {
        var m = new MensagemAviso("rh@x.com", [new ItemAviso("Ana <b>", "ambiental", "CBSP", Hoje - 1, -1), new ItemAviso("Bia", "qc", "ASO", Hoje + 7, 7)]);
        Assert.Contains("(2 itens, 1 vencido)", AvisosEmail.Assunto(m, Hoje));
        var html = AvisosEmail.Corpo(m, AvisosEmail.NomeSetor, "https://exemplo");
        Assert.Contains("Ana &lt;b&gt;", html); // texto escapado
        Assert.Contains("Venceu ontem", html);
        Assert.StartsWith("<div style=\"font-family:Segoe UI,Arial,sans-serif;font-size:14px;color:#1e2228\"><p style=\"margin:0 0 8px\">Olá, segue a lista", html);
        Assert.DoesNotContain("<h2", html); // sem título: a abertura vai direto para as tabelas
        Assert.Contains("Vence em 7 dias", html);
        Assert.Contains(">QC<", html);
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
        }
        finally
        {
            Microsoft.Data.Sqlite.SqliteConnection.ClearAllPools();
            try { Directory.Delete(pasta, true); } catch (IOException) { }
        }
    }
}
