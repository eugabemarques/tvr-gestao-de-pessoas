using System.Net;
using System.Text;
using System.Text.Json.Nodes;
using Azure.Core;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging.Abstractions;
using Toveri.Api.Compartilhado;

namespace Toveri.Testes;

/// <summary>Pastas por setor no SharePoint, com um Graph simulado em memória (dados fictícios).</summary>
public class EnvioSharePointPastasTests
{
    /// <summary>Biblioteca simulada: caminho (a partir da pasta do RH) → id. Pastas e arquivos.</summary>
    private sealed class GraphFalso : HttpMessageHandler
    {
        public readonly Dictionary<string, string> Itens = new();
        public readonly HashSet<string> Pastas = new();
        private int _n;

        public void CriarPasta(string caminho)
        {
            var partes = caminho.Split('/');
            for (var i = 1; i <= partes.Length; i++)
            {
                var c = string.Join('/', partes[..i]);
                if (Itens.TryAdd(c, "id" + ++_n)) Pastas.Add(c);
            }
        }

        private static HttpResponseMessage Resp(HttpStatusCode st, JsonObject? corpo = null) =>
            new(st) { Content = new StringContent(corpo?.ToJsonString() ?? "", Encoding.UTF8, "application/json") };

        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage req, CancellationToken ct)
        {
            var url = req.RequestUri!.OriginalString.Split('?')[0];
            const string raiz = "/drives/DRIVE/items/RAIZ";
            var i = url.IndexOf(raiz, StringComparison.Ordinal);
            var resto = i >= 0 ? url[(i + raiz.Length)..] : "";
            if (req.Method == HttpMethod.Put && resto.StartsWith(":/") && resto.EndsWith(":/content"))
            {
                var caminho = Uri.UnescapeDataString(resto[2..^":/content".Length]);
                var pai = caminho[..caminho.LastIndexOf('/')];
                CriarPasta(pai);
                Itens[caminho] = Itens.GetValueOrDefault(caminho) ?? "id" + ++_n;
                return Resp(HttpStatusCode.Created, new JsonObject { ["id"] = Itens[caminho] });
            }
            if (req.Method == HttpMethod.Get && resto.StartsWith(":/"))
            {
                var caminho = Uri.UnescapeDataString(resto[2..]);
                return Itens.TryGetValue(caminho, out var id) ? Resp(HttpStatusCode.OK, new JsonObject { ["id"] = id }) : Resp(HttpStatusCode.NotFound);
            }
            if (req.Method == HttpMethod.Post && resto == "/children")
            {
                var nome = JsonNode.Parse(await req.Content!.ReadAsStringAsync(ct))!["name"]!.ToString();
                if (Itens.ContainsKey(nome)) return Resp(HttpStatusCode.Conflict);
                CriarPasta(nome);
                return Resp(HttpStatusCode.Created, new JsonObject { ["id"] = Itens[nome] });
            }
            if (req.Method == HttpMethod.Patch)
            {
                var id = url[(url.LastIndexOf('/') + 1)..];
                var destinoId = JsonNode.Parse(await req.Content!.ReadAsStringAsync(ct))!["parentReference"]!["id"]!.ToString();
                var origem = Itens.First(x => x.Value == id).Key;
                var destino = Itens.First(x => x.Value == destinoId).Key;
                var novo = destino + "/" + origem[(origem.LastIndexOf('/') + 1)..];
                if (Itens.ContainsKey(novo)) return Resp(HttpStatusCode.Conflict);
                foreach (var k in Itens.Keys.Where(k => k == origem || k.StartsWith(origem + "/")).ToList())
                {
                    var nk = novo + k[origem.Length..];
                    Itens[nk] = Itens[k];
                    Itens.Remove(k);
                    if (Pastas.Remove(k)) Pastas.Add(nk);
                }
                return Resp(HttpStatusCode.OK, new JsonObject { ["id"] = id });
            }
            return Resp(HttpStatusCode.BadRequest);
        }
    }

    private sealed class TokenFalso : TokenCredential
    {
        public override AccessToken GetToken(TokenRequestContext c, CancellationToken ct) => new("t", DateTimeOffset.MaxValue);
        public override ValueTask<AccessToken> GetTokenAsync(TokenRequestContext c, CancellationToken ct) => new(GetToken(c, ct));
    }

    private static JsonArray Ops(string json) => JsonNode.Parse(json)!.AsArray();

    [Fact]
    public async Task Separa_por_setor_move_quem_muda_e_as_pastas_antigas_da_raiz()
    {
        var dir = Path.Combine(Path.GetTempPath(), "toveri-sp-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(dir);
        try
        {
            var e = new EstadoCompartilhado(dir);
            var cfg = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?> { ["Toveri:SpDriveId"] = "DRIVE", ["Toveri:SpPastaId"] = "RAIZ" }).Build();
            var g = new GraphFalso();
            var sp = new EnvioSharePoint(e, cfg, NullLogger<EnvioSharePoint>.Instance, g, new TokenFalso());

            // Pasta antiga, de antes das pastas por setor: na raiz, com a ficha já enviada.
            g.CriarPasta("Ana Fictícia");
            g.Itens["Ana Fictícia/Cadastro.txt"] = "idAna";
            using (var c = e.Conexao())
            using (var cmd = c.CreateCommand())
            {
                cmd.CommandText = "INSERT INTO sp_pastas(pessoa_id,nome) VALUES('1','Ana Fictícia')";
                cmd.ExecuteNonQuery();
            }
            await e.GravarPatch(Ops("""
                [{"c":"people","k":"1","v":{"id":1,"name":"Ana Fictícia","setor":"ambiental"}},
                 {"c":"people","k":"2","v":{"id":2,"name":"Bruno Fictício","setor":"qc"}},
                 {"c":"people","k":"3","v":{"id":3,"name":"Caio Fictício","setor":""}}]
                """), "teste");
            sp.Agendar(e.Ler().Dados!["people"]!.AsArray().ToList());
            await sp.Processar(default);

            Assert.Contains("Ambiental/Ana Fictícia/Cadastro.txt", g.Itens.Keys);
            Assert.DoesNotContain("Ana Fictícia", g.Itens.Keys);
            Assert.Equal("idAna", g.Itens["Ambiental/Ana Fictícia/Cadastro.txt"]); // movida, não recriada
            Assert.Contains("QC/Bruno Fictício/Cadastro.txt", g.Itens.Keys);
            Assert.Contains("Sem setor/Caio Fictício/Cadastro.txt", g.Itens.Keys);

            // Bruno muda de QC para HSE: a pasta inteira vai para HSE e a ficha nova é gravada lá.
            await e.GravarPatch(Ops("""[{"c":"people","k":"2","v":{"id":2,"name":"Bruno Fictício","setor":"hse"}}]"""), "teste");
            sp.Agendar(e.Ler().Dados!["people"]!.AsArray().ToList());
            await sp.Processar(default);
            Assert.Contains("HSE/Bruno Fictício/Cadastro.txt", g.Itens.Keys);
            Assert.DoesNotContain("QC/Bruno Fictício", g.Itens.Keys);
            Assert.Contains("QC", g.Pastas); // nada é apagado: a pasta do setor continua

            // Nada mais a fazer na rodada seguinte.
            Assert.Equal(0, await sp.Processar(default));
        }
        finally
        {
            Microsoft.Data.Sqlite.SqliteConnection.ClearAllPools();
            try { Directory.Delete(dir, true); } catch (IOException) { }
        }
    }

    [Fact]
    public void Pasta_do_setor_usa_o_nome_do_setor()
    {
        Assert.Equal("Geólogos de Poço", EnvioSharePoint.PastaDoSetor(JsonNode.Parse("""{"setor":"geologos"}""")!.AsObject()));
        Assert.Equal("Manutenção Offshore", EnvioSharePoint.PastaDoSetor(JsonNode.Parse("""{"setor":"manutencao"}""")!.AsObject()));
        Assert.Equal("Sem setor", EnvioSharePoint.PastaDoSetor(JsonNode.Parse("""{"name":"x"}""")!.AsObject()));
    }
}
