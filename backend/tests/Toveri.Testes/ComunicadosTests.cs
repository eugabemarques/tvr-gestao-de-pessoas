using System.Text;
using Toveri.Api.Compartilhado;

namespace Toveri.Testes;

public class ComunicadosTests
{
    // 23/12/2026 às 12h em Brasília (15h UTC)
    private static readonly DateTimeOffset Agora = new(2026, 12, 23, 15, 0, 0, TimeSpan.Zero);

    private static EntradaComunicado Aviso(string titulo = "Recesso", string texto = "Texto", string? publicar = null, string? expira = null, bool fixado = false) =>
        new("aviso", titulo, texto, "RH", fixado, publicar, expira, null, null, false);

    private static EntradaComunicado Aniversario(string dia, bool anual = false, string nome = "Mariana Costa", string setor = "Administrativo") =>
        new("aniversario", null, null, null, false, dia, null, nome, setor, anual);

    private static Comunicado Valido(EntradaComunicado e)
    {
        var (c, erro) = Comunicados.Validar(e, "1", "Gabriel", Agora);
        Assert.Null(erro);
        return c!;
    }

    private static Comunicados Banco() =>
        new(new EstadoCompartilhado(Path.Combine(Path.GetTempPath(), "toveri-com-" + Guid.NewGuid().ToString("N"))));

    [Fact]
    public void Aviso_sem_data_publica_na_hora_e_fica_no_ar()
    {
        var c = Valido(Aviso());
        Assert.Equal("2026-12-23T15:00:00Z", c.Publicar);
        Assert.Equal("no ar", Comunicados.Situacao(c, Agora));
        Assert.True(Comunicados.NoPortal(c, Agora));
    }

    [Fact]
    public void Aviso_agendado_nao_vai_ao_portal_antes_da_hora()
    {
        var c = Valido(Aviso(publicar: "2026-12-24T11:00:00Z"));
        Assert.Equal("agendado", Comunicados.Situacao(c, Agora));
        Assert.False(Comunicados.NoPortal(c, Agora));
        Assert.True(Comunicados.NoPortal(c, Agora.AddDays(1)));
    }

    [Fact]
    public void Aviso_sai_do_ar_no_fim_do_dia_de_saida_no_horario_de_Brasilia()
    {
        var c = Valido(Aviso(expira: "2026-12-23"));
        Assert.Equal("no ar", Comunicados.Situacao(c, Agora));
        // 23/12 às 23h30 em Brasília = 24/12 às 02h30 UTC: ainda no ar
        Assert.Equal("no ar", Comunicados.Situacao(c, new DateTimeOffset(2026, 12, 24, 2, 30, 0, TimeSpan.Zero)));
        Assert.Equal("expirado", Comunicados.Situacao(c, new DateTimeOffset(2026, 12, 24, 3, 30, 0, TimeSpan.Zero)));
    }

    [Theory]
    [InlineData("", "Texto", "Escreva o título do aviso.")]
    [InlineData("Título", " ", "Escreva o texto do aviso.")]
    public void Aviso_precisa_de_titulo_e_texto(string titulo, string texto, string erro) =>
        Assert.Equal(erro, Comunicados.Validar(Aviso(titulo, texto), "1", "G", Agora).Erro);

    [Fact]
    public void Saida_antes_da_publicacao_e_recusada()
    {
        var (_, erro) = Comunicados.Validar(Aviso(publicar: "2026-12-30T12:00:00Z", expira: "2026-12-29"), "1", "G", Agora);
        Assert.Equal("A data de saída precisa ser no dia da publicação ou depois.", erro);
    }

    [Fact]
    public void Aniversario_monta_titulo_e_mensagem_e_aparece_so_no_dia()
    {
        var c = Valido(Aniversario("2026-12-23"));
        Assert.Equal("Feliz aniversário, Mariana!", c.Titulo);
        Assert.Equal("Hoje é aniversário de Mariana Costa (Administrativo). Deixe seus parabéns! 🎉", c.Texto);
        Assert.Equal("Aniversário", c.Categoria);
        Assert.Equal("hoje", Comunicados.Situacao(c, Agora));
        Assert.Equal("passou", Comunicados.Situacao(c, Agora.AddDays(1)));
        Assert.Equal("agendado", Comunicados.Situacao(c, Agora.AddDays(-1)));
    }

    [Fact]
    public void Aniversario_que_repete_volta_todo_ano()
    {
        var c = Valido(Aniversario("2025-12-23", anual: true));
        Assert.Equal("hoje", Comunicados.Situacao(c, Agora));
        Assert.Equal("agendado", Comunicados.Situacao(c, Agora.AddDays(1)));
        Assert.Equal("hoje", Comunicados.Situacao(c, Agora.AddYears(1)));
    }

    [Fact]
    public void Aniversario_em_29_de_fevereiro_aparece_em_28_nos_anos_sem_29()
    {
        var c = Valido(Aniversario("2024-02-29", anual: true));
        var meioDia = (int ano, int mes, int dia) => new DateTimeOffset(ano, mes, dia, 15, 0, 0, TimeSpan.Zero);
        Assert.Equal("hoje", Comunicados.Situacao(c, meioDia(2027, 2, 28)));
        Assert.Equal("agendado", Comunicados.Situacao(c, meioDia(2028, 2, 28)));
        Assert.Equal("hoje", Comunicados.Situacao(c, meioDia(2028, 2, 29)));
    }

    [Fact]
    public void Tipo_desconhecido_e_recusado() =>
        Assert.Equal("Tipo de comunicado inválido.", Comunicados.Validar(new EntradaComunicado("outro", "a", "b", null, false, null, null, null, null, false), "1", "G", Agora).Erro);

    [Fact]
    public void Cria_edita_exclui_e_guarda_quem_criou()
    {
        var b = Banco();
        var c = b.Criar(Valido(Aviso("Primeiro")), "rh1@exemplo.com.br", Agora);
        Assert.Equal("Gabriel", c.Autor);
        var (editado, _) = Comunicados.Validar(Aviso("Primeiro, corrigido", fixado: true), c.Id, c.Autor, Agora);
        Assert.True(b.Atualizar(editado!, "rh2@exemplo.com.br", Agora));
        var lido = b.Obter(c.Id)!;
        Assert.Equal("Primeiro, corrigido", lido.Titulo);
        Assert.True(lido.Fixado);
        Assert.Equal("Gabriel", lido.Autor);
        Assert.True(b.Excluir(c.Id, "rh2@exemplo.com.br", Agora));
        Assert.Null(b.Obter(c.Id));
        Assert.Empty(b.Todos());
        Assert.False(b.Excluir(c.Id, "rh2@exemplo.com.br", Agora));
    }

    [Fact]
    public void Ciencia_vale_uma_vez_por_pessoa_e_so_para_aviso_no_ar()
    {
        var b = Banco();
        var c = b.Criar(Valido(Aviso()), "g", Agora);
        Assert.Null(b.RegistrarCiencia(c.Id, "Ana@Exemplo.com.br", "Ana", Agora));
        Assert.Null(b.RegistrarCiencia(c.Id, "ana@exemplo.com.br", "Ana", Agora.AddHours(1)));
        var l = b.Ciencias(c.Id);
        Assert.Single(l);
        Assert.Equal("ana@exemplo.com.br", l[0].Email);
        Assert.StartsWith("2026-12-23T15:00:00", l[0].Quando);
        Assert.Equal([c.Id], b.CienciasDe("ANA@exemplo.com.br"));
        Assert.Equal(1, b.ListaAdmin(Agora).Single().Ciencias);

        var agendado = b.Criar(Valido(Aviso(publicar: "2027-01-10T12:00:00Z")), "g", Agora);
        Assert.Equal("Este aviso não está mais no ar.", b.RegistrarCiencia(agendado.Id, "ana@exemplo.com.br", "Ana", Agora));
        var aniv = b.Criar(Valido(Aniversario("2026-12-23")), "g", Agora);
        Assert.Equal("Este aviso não está mais no ar.", b.RegistrarCiencia(aniv.Id, "ana@exemplo.com.br", "Ana", Agora));
        Assert.Equal("Este aviso não está mais no ar.", b.RegistrarCiencia("999", "ana@exemplo.com.br", "Ana", Agora));
    }

    [Fact]
    public void Le_locatario_e_vencimento_do_token()
    {
        static string B64(string s) => Convert.ToBase64String(Encoding.UTF8.GetBytes(s)).TrimEnd('=').Replace('+', '-').Replace('/', '_');
        var token = B64("{\"alg\":\"none\"}") + "." + B64("{\"tid\":\"874641cf-fce4-4923-b71f-a1d725541626\",\"exp\":1798470000}") + ".x";
        var (tid, exp) = IdentidadePortal.LerToken(token);
        Assert.Equal("874641cf-fce4-4923-b71f-a1d725541626", tid);
        Assert.Equal(DateTimeOffset.FromUnixTimeSeconds(1798470000), exp);
        Assert.Equal((null, null), IdentidadePortal.LerToken("nao-e-token"));
        Assert.Equal((null, null), IdentidadePortal.LerToken("a.!!!.c"));
    }
}
