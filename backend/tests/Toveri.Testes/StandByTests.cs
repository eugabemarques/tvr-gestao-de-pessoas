using Toveri.Dominio;
using Toveri.Dominio.Escala;

namespace Toveri.Testes;

/// <summary>
/// Stand-by: dias em terra entre o translado de ida e o embarque. Trabalhados, sem folga e fora da dobra.
/// Exemplo: translado 15/11, stand-by 16/11 a 18/11, embarque 19/11 com 42 dias.
/// </summary>
public class StandByTests
{
    private static Embarque ComStandBy(int standBy = 3, int dobra = 0) =>
        new() { Inicio = new(2026, 11, 19), DiasEmbarcado = 42, DiasDobra = dobra, DiasStandBy = standBy };

    [Fact]
    public void Stand_by_fica_entre_o_translado_e_o_embarque_e_nao_gera_folga()
    {
        var p = CalculadoraEscala.Projetar(EscalaTests.Escala42x42(), [ComStandBy()], new(2026, 11, 19)).First();

        Assert.Equal(new DateOnly(2026, 11, 15), p.InicioDoCiclo);
        Assert.Equal(new DateOnly(2026, 11, 16), p.InicioDoStandBy);
        Assert.Equal(new DateOnly(2026, 12, 30), p.UltimoDiaABordo);
        Assert.Equal(42, p.DiasFolga);
        Assert.Equal(new DateOnly(2027, 2, 10), p.UltimoDiaDeFolga);
        Assert.Equal(46, p.DiasTrabalhados); // 42 a bordo + 1 translado + 3 stand-by
    }

    [Fact]
    public void Dobra_continua_contando_so_os_dias_a_bordo()
    {
        var p = CalculadoraEscala.Projetar(EscalaTests.Escala42x42(), [ComStandBy(dobra: 5)], new(2026, 11, 19)).First();
        Assert.Equal(47, p.DiasABordo);
        Assert.Equal(47, p.DiasFolga);
        Assert.Equal(51, p.DiasTrabalhados);
    }

    [Theory]
    [InlineData("2026-11-15", TipoSituacao.TransladoIda, 1)]
    [InlineData("2026-11-16", TipoSituacao.StandBy, 1)]
    [InlineData("2026-11-18", TipoSituacao.StandBy, 3)]
    [InlineData("2026-11-19", TipoSituacao.Embarcado, 1)]
    public void Situacao_dia_a_dia(string data, TipoSituacao tipo, int dia)
    {
        var s = CalculadoraEscala.SituacaoEm(EscalaTests.Escala42x42(), [ComStandBy()], DateOnly.Parse(data));
        Assert.Equal(tipo, s.Tipo);
        Assert.Equal(dia, s.DiaDaFase);
    }

    [Fact]
    public void Translado_do_embarque_seguinte_conta_o_stand_by_dele()
    {
        // 1º embarque termina 30/12 com folga até 10/02; o seguinte tem translado 09/02, stand-by 10/02 e embarque 11/02:
        // o translado cai na folga, então sobram 2 dias de folga não gozados.
        var seguinte = new Embarque { Inicio = new(2027, 2, 11), DiasEmbarcado = 42, DiasStandBy = 1 };
        var p = CalculadoraEscala.Projetar(EscalaTests.Escala42x42(), [ComStandBy(), seguinte], new(2027, 2, 11));
        Assert.Equal(new DateOnly(2027, 2, 9), p[1].InicioDoCiclo);
        Assert.Equal(2, p[0].DiasFolgaNaoGozados);
    }

    [Theory]
    [InlineData(-1)]
    [InlineData(31)]
    public void Stand_by_fora_do_limite_e_recusado(int dias) =>
        Assert.Throws<RegraDeNegocioException>(() =>
            CalculadoraEscala.Projetar(EscalaTests.Escala42x42(), [ComStandBy(dias)], new(2026, 11, 19)));
}
