using System.Globalization;
using System.Text.Json.Nodes;
using Microsoft.Data.Sqlite;

namespace Toveri.Api.Compartilhado;

/// <summary>O que a tela Comunicados envia ao criar ou editar. <c>Tipo</c>: "aviso" ou "aniversario".</summary>
public sealed record EntradaComunicado(
    string? Tipo, string? Titulo, string? Texto, string? Categoria, bool Fixado,
    string? Publicar, string? Expira, string? Nome, string? Setor, bool Anual);

/// <summary>
/// Um comunicado, no formato que o portal já usa nos avisos. <c>Publicar</c>: aviso = data e hora ISO (UTC);
/// aniversário = só a data (aaaa-mm-dd). <c>Expira</c>: só a data (o aviso sai do ar no fim desse dia) ou vazio.
/// </summary>
public sealed record Comunicado(
    string Id, string Tipo, string Titulo, string Texto, string Categoria, bool Fixado,
    string Publicar, string Expira, string Nome, string Setor, bool Anual, string Autor);

/// <summary>Linha da tela Comunicados: o comunicado, a situação de hoje e quantas pessoas deram ciência.</summary>
public sealed record ComunicadoAdmin(Comunicado Comunicado, string Situacao, int Ciencias, string CriadoPor, string CriadoEm, string? AtualizadoPor, string? AtualizadoEm);

public sealed record Ciencia(string Nome, string Email, string Quando);

/// <summary>
/// Comunicados do Portal TOVERI (avisos e aniversários), cadastrados na tela Comunicados do Gestão de Pessoas
/// (só Acesso total), e a ciência de cada pessoa, registrada pelo portal ("Li e estou ciente").
/// Guardados no mesmo SQLite dos dados compartilhados. Excluir só esconde (as ciências continuam guardadas).
/// </summary>
public sealed class Comunicados
{
    public const int MaxTitulo = 150, MaxTexto = 4000, MaxCategoria = 40, MaxNome = 120, MaxSetor = 60;
    public const string TipoAviso = "aviso", TipoAniversario = "aniversario";

    private static readonly TimeZoneInfo Brasilia = FusoBrasilia();
    private readonly EstadoCompartilhado _estado;

    public Comunicados(EstadoCompartilhado estado)
    {
        _estado = estado;
        using var c = _estado.Conexao();
        using var cmd = c.CreateCommand();
        cmd.CommandText = """
            CREATE TABLE IF NOT EXISTS comunicados(
              id INTEGER PRIMARY KEY, tipo TEXT NOT NULL, titulo TEXT NOT NULL, texto TEXT NOT NULL, categoria TEXT NOT NULL,
              fixado INTEGER NOT NULL, publicar TEXT NOT NULL, expira TEXT, nome TEXT NOT NULL, setor TEXT NOT NULL, anual INTEGER NOT NULL,
              criado_em TEXT NOT NULL, criado_por TEXT NOT NULL, criado_por_nome TEXT NOT NULL,
              atualizado_em TEXT, atualizado_por TEXT, excluido_em TEXT, excluido_por TEXT);
            CREATE TABLE IF NOT EXISTS comunicados_ciencias(
              comunicado INTEGER NOT NULL, email TEXT NOT NULL, nome TEXT NOT NULL, quando TEXT NOT NULL,
              PRIMARY KEY(comunicado, email));
            """;
        cmd.ExecuteNonQuery();
    }

    /* ---------------- regras ---------------- */

    /// <summary>Dia de hoje no horário de Brasília.</summary>
    public static DateOnly Hoje(DateTimeOffset agora) => DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(agora, Brasilia).DateTime);

    /// <summary>
    /// Situação do comunicado agora: aviso = "agendado", "no ar" ou "expirado";
    /// aniversário = "hoje", "agendado" (dia ainda não chegou ou repete todo ano) ou "passou".
    /// </summary>
    public static string Situacao(Comunicado c, DateTimeOffset agora)
    {
        var hoje = Hoje(agora);
        if (c.Tipo == TipoAniversario)
        {
            var d = DateOnly.ParseExact(c.Publicar, "yyyy-MM-dd", CultureInfo.InvariantCulture);
            if (d > hoje) return "agendado";
            if (d == hoje || (c.Anual && MesmoDia(d, hoje))) return "hoje";
            return c.Anual ? "agendado" : "passou";
        }
        if (DateTimeOffset.Parse(c.Publicar, CultureInfo.InvariantCulture) > agora) return "agendado";
        if (c.Expira.Length > 0 && DateOnly.ParseExact(c.Expira, "yyyy-MM-dd", CultureInfo.InvariantCulture) < hoje) return "expirado";
        return "no ar";
    }

    /// <summary>Mesmo dia e mês; quem nasceu em 29/02 aparece em 28/02 nos anos sem 29.</summary>
    private static bool MesmoDia(DateOnly nasc, DateOnly hoje) =>
        nasc.Month == hoje.Month && (nasc.Day == hoje.Day || (nasc.Month == 2 && nasc.Day == 29 && hoje.Day == 28 && !DateTime.IsLeapYear(hoje.Year)));

    /// <summary>O portal mostra os avisos no ar e os aniversários do dia; o resto (agendados, expirados) não sai daqui.</summary>
    public static bool NoPortal(Comunicado c, DateTimeOffset agora) => Situacao(c, agora) is "no ar" or "hoje";

    /// <summary>Confere e completa o que veio da tela. Devolve o comunicado pronto para gravar, ou a mensagem de erro.</summary>
    public static (Comunicado? Comunicado, string? Erro) Validar(EntradaComunicado e, string id, string autor, DateTimeOffset agora)
    {
        static string Limpo(string? s) => (s ?? "").Trim();
        var tipo = Limpo(e.Tipo).ToLowerInvariant();
        if (tipo == TipoAniversario)
        {
            var nome = Limpo(e.Nome);
            var setor = Limpo(e.Setor);
            if (nome.Length == 0) return (null, "Informe o nome do aniversariante.");
            if (nome.Length > MaxNome) return (null, "Nome grande demais.");
            if (setor.Length > MaxSetor) return (null, "Setor grande demais.");
            if (!DateOnly.TryParseExact(Limpo(e.Publicar), "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var dia))
                return (null, "Informe o dia do aniversário.");
            var primeiro = nome.Split(' ', StringSplitOptions.RemoveEmptyEntries)[0];
            var titulo = Limpo(e.Titulo);
            var texto = Limpo(e.Texto);
            if (titulo.Length == 0) titulo = $"Feliz aniversário, {primeiro}!";
            if (texto.Length == 0) texto = $"Hoje é aniversário de {nome}{(setor.Length > 0 ? $" ({setor})" : "")}. Deixe seus parabéns! 🎉";
            if (titulo.Length > MaxTitulo) return (null, $"O título pode ter até {MaxTitulo} caracteres.");
            if (texto.Length > MaxTexto) return (null, $"A mensagem pode ter até {MaxTexto} caracteres.");
            return (new Comunicado(id, TipoAniversario, titulo, texto, "Aniversário", false, dia.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture), "", nome, setor, e.Anual, autor), null);
        }
        if (tipo != TipoAviso) return (null, "Tipo de comunicado inválido.");
        var t = Limpo(e.Titulo);
        var x = Limpo(e.Texto);
        var cat = Limpo(e.Categoria);
        if (t.Length == 0) return (null, "Escreva o título do aviso.");
        if (x.Length == 0) return (null, "Escreva o texto do aviso.");
        if (t.Length > MaxTitulo) return (null, $"O título pode ter até {MaxTitulo} caracteres.");
        if (x.Length > MaxTexto) return (null, $"O texto pode ter até {MaxTexto} caracteres.");
        if (cat.Length > MaxCategoria) return (null, $"A categoria pode ter até {MaxCategoria} caracteres.");
        if (cat.Length == 0) cat = "Geral";
        var quando = agora;
        if (Limpo(e.Publicar).Length > 0 && !DateTimeOffset.TryParse(Limpo(e.Publicar), CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal, out quando))
            return (null, "Data de publicação inválida.");
        var expira = "";
        if (Limpo(e.Expira).Length > 0)
        {
            if (!DateOnly.TryParseExact(Limpo(e.Expira), "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var ex))
                return (null, "Data de saída inválida.");
            if (ex < Hoje(quando)) return (null, "A data de saída precisa ser no dia da publicação ou depois.");
            expira = ex.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
        }
        return (new Comunicado(id, TipoAviso, t, x, cat, e.Fixado, quando.ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ", CultureInfo.InvariantCulture), expira, "", "", false, autor), null);
    }

    /* ---------------- banco ---------------- */

    private const string Colunas = "id,tipo,titulo,texto,categoria,fixado,publicar,expira,nome,setor,anual,criado_por_nome";

    private static Comunicado Ler(SqliteDataReader r) => new(
        r.GetInt64(0).ToString(CultureInfo.InvariantCulture), r.GetString(1), r.GetString(2), r.GetString(3), r.GetString(4), r.GetInt64(5) != 0,
        r.GetString(6), r.IsDBNull(7) ? "" : r.GetString(7), r.GetString(8), r.GetString(9), r.GetInt64(10) != 0, r.GetString(11));

    /// <summary>Todos os que não foram excluídos, mais recentes primeiro.</summary>
    public List<Comunicado> Todos()
    {
        using var c = _estado.Conexao();
        using var cmd = c.CreateCommand();
        cmd.CommandText = $"SELECT {Colunas} FROM comunicados WHERE excluido_em IS NULL ORDER BY publicar DESC, id DESC";
        using var r = cmd.ExecuteReader();
        var l = new List<Comunicado>();
        while (r.Read()) l.Add(Ler(r));
        return l;
    }

    public Comunicado? Obter(string id)
    {
        if (!long.TryParse(id, NumberStyles.None, CultureInfo.InvariantCulture, out var n)) return null;
        using var c = _estado.Conexao();
        using var cmd = c.CreateCommand();
        cmd.CommandText = $"SELECT {Colunas} FROM comunicados WHERE id=$id AND excluido_em IS NULL";
        cmd.Parameters.AddWithValue("$id", n);
        using var r = cmd.ExecuteReader();
        return r.Read() ? Ler(r) : null;
    }

    /// <summary>Lista da tela Comunicados, com a situação e o número de ciências.</summary>
    public List<ComunicadoAdmin> ListaAdmin(DateTimeOffset agora)
    {
        using var c = _estado.Conexao();
        using var cmd = c.CreateCommand();
        cmd.CommandText = $"""
            SELECT {Colunas}, criado_por, criado_em, atualizado_por, atualizado_em,
                   (SELECT COUNT(*) FROM comunicados_ciencias x WHERE x.comunicado=comunicados.id)
            FROM comunicados WHERE excluido_em IS NULL ORDER BY publicar DESC, id DESC
            """;
        using var r = cmd.ExecuteReader();
        var l = new List<ComunicadoAdmin>();
        while (r.Read())
        {
            var com = Ler(r);
            l.Add(new ComunicadoAdmin(com, Situacao(com, agora), (int)r.GetInt64(16), r.GetString(12), r.GetString(13),
                r.IsDBNull(14) ? null : r.GetString(14), r.IsDBNull(15) ? null : r.GetString(15)));
        }
        return l;
    }

    public Comunicado Criar(Comunicado com, string usuario, DateTimeOffset agora)
    {
        using var c = _estado.Conexao();
        using var cmd = c.CreateCommand();
        cmd.CommandText = """
            INSERT INTO comunicados(tipo,titulo,texto,categoria,fixado,publicar,expira,nome,setor,anual,criado_em,criado_por,criado_por_nome)
            VALUES($tipo,$titulo,$texto,$categoria,$fixado,$publicar,$expira,$nome,$setor,$anual,$t,$u,$autor);
            SELECT last_insert_rowid();
            """;
        Parametros(cmd, com);
        cmd.Parameters.AddWithValue("$t", agora.ToUniversalTime().ToString("O"));
        cmd.Parameters.AddWithValue("$u", usuario);
        cmd.Parameters.AddWithValue("$autor", com.Autor);
        var id = Convert.ToInt64(cmd.ExecuteScalar(), CultureInfo.InvariantCulture).ToString(CultureInfo.InvariantCulture);
        var novo = com with { Id = id };
        _estado.Auditar(usuario, "criou comunicado", Detalhe(novo));
        return novo;
    }

    /// <summary>Atualiza o conteúdo. O autor (quem criou) não muda. Devolve false se não existe (ou foi excluído).</summary>
    public bool Atualizar(Comunicado com, string usuario, DateTimeOffset agora)
    {
        var antes = Obter(com.Id);
        if (antes is null) return false;
        using var c = _estado.Conexao();
        using var cmd = c.CreateCommand();
        cmd.CommandText = """
            UPDATE comunicados SET tipo=$tipo,titulo=$titulo,texto=$texto,categoria=$categoria,fixado=$fixado,publicar=$publicar,
              expira=$expira,nome=$nome,setor=$setor,anual=$anual,atualizado_em=$t,atualizado_por=$u
            WHERE id=$id AND excluido_em IS NULL
            """;
        Parametros(cmd, com);
        cmd.Parameters.AddWithValue("$id", long.Parse(com.Id, CultureInfo.InvariantCulture));
        cmd.Parameters.AddWithValue("$t", agora.ToUniversalTime().ToString("O"));
        cmd.Parameters.AddWithValue("$u", usuario);
        cmd.ExecuteNonQuery();
        _estado.Auditar(usuario, "alterou comunicado", new JsonObject { ["antes"] = Detalhe(antes), ["depois"] = Detalhe(com) });
        return true;
    }

    public bool Excluir(string id, string usuario, DateTimeOffset agora)
    {
        var antes = Obter(id);
        if (antes is null) return false;
        using var c = _estado.Conexao();
        using var cmd = c.CreateCommand();
        cmd.CommandText = "UPDATE comunicados SET excluido_em=$t, excluido_por=$u WHERE id=$id AND excluido_em IS NULL";
        cmd.Parameters.AddWithValue("$id", long.Parse(id, CultureInfo.InvariantCulture));
        cmd.Parameters.AddWithValue("$t", agora.ToUniversalTime().ToString("O"));
        cmd.Parameters.AddWithValue("$u", usuario);
        cmd.ExecuteNonQuery();
        _estado.Auditar(usuario, "excluiu comunicado", Detalhe(antes));
        return true;
    }

    /// <summary>Quem deu ciência de um comunicado, na ordem em que confirmou.</summary>
    public List<Ciencia> Ciencias(string id)
    {
        if (!long.TryParse(id, NumberStyles.None, CultureInfo.InvariantCulture, out var n)) return [];
        using var c = _estado.Conexao();
        using var cmd = c.CreateCommand();
        cmd.CommandText = "SELECT nome,email,quando FROM comunicados_ciencias WHERE comunicado=$id ORDER BY quando, nome";
        cmd.Parameters.AddWithValue("$id", n);
        using var r = cmd.ExecuteReader();
        var l = new List<Ciencia>();
        while (r.Read()) l.Add(new Ciencia(r.GetString(0), r.GetString(1), r.GetString(2)));
        return l;
    }

    /// <summary>Ids dos comunicados de que a pessoa já deu ciência.</summary>
    public List<string> CienciasDe(string email)
    {
        using var c = _estado.Conexao();
        using var cmd = c.CreateCommand();
        cmd.CommandText = "SELECT comunicado FROM comunicados_ciencias WHERE email=$e";
        cmd.Parameters.AddWithValue("$e", email.ToLowerInvariant());
        using var r = cmd.ExecuteReader();
        var l = new List<string>();
        while (r.Read()) l.Add(r.GetInt64(0).ToString(CultureInfo.InvariantCulture));
        return l;
    }

    /// <summary>
    /// Registra a ciência (uma vez por pessoa; confirmar de novo não muda a data). Só vale para aviso no ar no portal.
    /// Devolve null se deu certo, ou a mensagem de erro.
    /// </summary>
    public string? RegistrarCiencia(string id, string email, string nome, DateTimeOffset agora)
    {
        var com = Obter(id);
        if (com is null || com.Tipo != TipoAviso || !NoPortal(com, agora)) return "Este aviso não está mais no ar.";
        using var c = _estado.Conexao();
        using var cmd = c.CreateCommand();
        cmd.CommandText = "INSERT OR IGNORE INTO comunicados_ciencias(comunicado,email,nome,quando) VALUES($id,$e,$n,$t)";
        cmd.Parameters.AddWithValue("$id", long.Parse(id, CultureInfo.InvariantCulture));
        cmd.Parameters.AddWithValue("$e", email.ToLowerInvariant());
        cmd.Parameters.AddWithValue("$n", nome.Length > MaxNome ? nome[..MaxNome] : nome);
        cmd.Parameters.AddWithValue("$t", agora.ToUniversalTime().ToString("O"));
        cmd.ExecuteNonQuery();
        return null;
    }

    private static void Parametros(SqliteCommand cmd, Comunicado com)
    {
        cmd.Parameters.AddWithValue("$tipo", com.Tipo);
        cmd.Parameters.AddWithValue("$titulo", com.Titulo);
        cmd.Parameters.AddWithValue("$texto", com.Texto);
        cmd.Parameters.AddWithValue("$categoria", com.Categoria);
        cmd.Parameters.AddWithValue("$fixado", com.Fixado ? 1 : 0);
        cmd.Parameters.AddWithValue("$publicar", com.Publicar);
        cmd.Parameters.AddWithValue("$expira", com.Expira.Length > 0 ? com.Expira : DBNull.Value);
        cmd.Parameters.AddWithValue("$nome", com.Nome);
        cmd.Parameters.AddWithValue("$setor", com.Setor);
        cmd.Parameters.AddWithValue("$anual", com.Anual ? 1 : 0);
    }

    private static JsonObject Detalhe(Comunicado c) => new()
    {
        ["id"] = c.Id, ["tipo"] = c.Tipo, ["titulo"] = c.Titulo, ["categoria"] = c.Categoria,
        ["publicar"] = c.Publicar, ["expira"] = c.Expira, ["fixado"] = c.Fixado,
    };

    private static TimeZoneInfo FusoBrasilia()
    {
        try { return TimeZoneInfo.FindSystemTimeZoneById("America/Sao_Paulo"); }
        catch (TimeZoneNotFoundException) { return TimeZoneInfo.CreateCustomTimeZone("BRT", TimeSpan.FromHours(-3), "Brasília", "Brasília"); }
    }
}
