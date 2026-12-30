import { describe, expect, it } from "vitest";
import { toDay } from "../datas";
import { anosValidade, campoObrigatorio, campos, campoToveri, curCampo, cursosDo, docFor, DOCS_TOVERI, docsToveriDo, docsDo, erroArq, escalaObrigatoria, fichaTexto, pedeBase, pedeDado, pendDocs, reqCursos, reqInfo, RESGATE_LIDER, setor, setoresComEscala, syncReqCur, VACDOC } from "../documentos";
import { fichaPdf } from "../exportacao";
import { esc, iniciais, nomeArquivoFicha, porNome, unesc } from "../texto";
import type { Pessoa } from "../tipos";
import { somaAnos } from "../validade";

const T = toDay("2026-11-13");
const vacinas = ["Covid-19", "DT (difteria e tétano)", "Febre amarela"].map((n) => ({ campo: "Vacina: " + n, name: n + ".pdf", fid: "x" }));

describe("documentos obrigatórios por setor", () => {
  it("ambiental soma CTF, Work Citation e cursos à base", () => {
    // o ASO é obrigatório em todos os setores (depois da admissão)
    expect(docsDo("administrativo").length).toBe(10);
    expect(docsDo("ambiental").length).toBe(16);
    expect(docsDo("")).toEqual([]);
    expect(reqCursos("ambiental")).toEqual(["CBSP", "THUET / BOSIET / FOET", "Norueguês / OEUK / ENG1", "ASO"]);
    expect(reqCursos("administrativo")).toEqual(["ASO"]);
    expect(reqCursos("administrativo", true)).toEqual([]);
  });
  it("Manutenção Offshore: cursos NR, Resgate, FIT TEST e ASO obrigatórios; Resgate Líder opcional", () => {
    const req = ["Resgate em Altura - Operador", "NR 06", "NR 20", "NR 26", "NR 33", "NR 34 Inicial", "NR 34 Máquinas Rotativas, Tratamento e Pintura", "NR 35", "FIT TEST", "ASO"];
    expect(reqCursos("manutencao")).toEqual(req);
    expect(docsDo("manutencao")).toContain(RESGATE_LIDER);
    expect(pendDocs({ setor: "manutencao", docs: [] })).not.toContain(RESGATE_LIDER);
    expect(reqInfo("manutencao", []).sec.cursos).toBe(10);
    // o certificado fica no campo com o nome do curso e conta como entregue
    expect(curCampo("NR 35")).toBe("NR 35");
    expect(curCampo("ASO")).toBe("ASO");
    expect(reqInfo("manutencao", [{ campo: curCampo("NR 35"), name: "nr35.pdf" }]).sec.cursos).toBe(9);
    // a ficha da Manutenção já abre com o ASO em primeiro, os demais obrigatórios e, logo depois, o Líder (opcional, não cobrado)
    const linhas = syncReqCur([], "manutencao", []);
    expect(linhas.map((r) => r.name)).toEqual(["ASO", ...req.filter((n) => n !== "ASO"), RESGATE_LIDER]);
    expect(linhas.at(-1)).toMatchObject({ req: false, opc: true });
    // curso já cadastrado vai para o lugar certo; linhas automáticas vazias saem ao trocar de setor
    const comLider = syncReqCur([{ name: "Curso X", valid: 5 }, { name: RESGATE_LIDER, valid: 9 }], "manutencao", []);
    expect(comLider.slice(-2).map((r) => r.name)).toEqual([RESGATE_LIDER, "Curso X"]);
    expect(comLider.find((r) => r.name === RESGATE_LIDER)).toMatchObject({ valid: 9, opc: true });
    expect(syncReqCur(linhas, "administrativo", []).map((r) => r.name)).toEqual(["ASO"]);
    expect(syncReqCur(linhas, "administrativo", [], true).map((r) => r.name)).toEqual([]);
    // nos outros setores nenhum opcional entra sozinho (Certificado PAM continua só em "Adicionar curso")
    expect(syncReqCur([], "ambiental", []).map((r) => r.name)).toEqual(["ASO", "CBSP", "THUET / BOSIET / FOET", "Norueguês / OEUK / ENG1"]);
    // em qualquer setor, o ASO já cadastrado vai para o topo, antes dos obrigatórios
    expect(syncReqCur([{ name: "MMO - Observação de Mamíferos Marinhos", valid: 3 }, { name: "ASO", valid: 7 }], "ambiental", [])[0]).toMatchObject({ name: "ASO", valid: 7 });
    // lista de escolha própria do setor; os outros setores mantêm a lista geral
    expect(cursosDo("manutencao").map((x) => x[0])).toContain(RESGATE_LIDER);
    expect(cursosDo("manutencao").map((x) => x[0])).not.toContain("CBSP");
    expect(cursosDo("ambiental").map((x) => x[0])).toContain("CBSP");
  });
  it("validade fixa: anos por curso no setor; Norueguês 2 anos em qualquer setor", () => {
    expect(anosValidade("NR 06", "manutencao")).toBe(1);
    expect(anosValidade("NR 35", "manutencao")).toBe(2);
    expect(anosValidade("Resgate em Altura - Operador", "manutencao")).toBe(2);
    expect(anosValidade(RESGATE_LIDER, "manutencao")).toBe(2);
    expect(anosValidade("FIT TEST", "manutencao")).toBe(1);
    expect(anosValidade("ASO", "manutencao")).toBe(1);
    // no Ambiental o ASO continua com a validade digitada
    expect(anosValidade("ASO", "ambiental")).toBeNull();
    expect(anosValidade("CBSP", "ambiental")).toBeNull();
    expect(anosValidade("Norueguês / OEUK / ENG1", "ambiental")).toBe(2);
    expect(somaAnos(toDay("2026-03-10"), 1)).toBe(toDay("2027-03-10"));
    expect(somaAnos(toDay("2028-02-29"), 1)).toBe(toDay("2029-02-28"));
  });
  it("QC e HSE: iguais ao Ambiental, sem Docs Toveri, Título de Eleitor, CTPS, CTF Ibama e comprovante de residência, com escala opcional", () => {
    for (const st of ["qc", "hse"]) {
      const l = docsDo(st);
      expect(l).toEqual(docsDo("ambiental").filter((n) => !["Título de Eleitor", "CTPS física (e CTPS digital)", "CTF Ibama (atualizado)", "Comprovante de Residência"].includes(n)));
      expect(pedeBase(st, "Comprovante de Residência")).toBe(false);
      expect(pendDocs({ setor: st, docs: [] })).not.toContain("Comprovante de Residência");
      expect(l).toContain("Work Citation");
      expect(reqCursos(st)).toEqual(reqCursos("ambiental"));
      expect(docsToveriDo(st)).toEqual([]);
      expect(pedeBase(st, "Título de Eleitor")).toBe(false);
      expect(pedeBase(st, "CTPS física (e CTPS digital)")).toBe(false);
      expect(pedeBase(st, "RG / CPF / CNH")).toBe(true);
      expect(setor(st)?.escala).toBe(true);
      expect(escalaObrigatoria(st)).toBe(false);
      expect(pedeDado(st, "emerg")).toBe(false);
    }
    expect(pedeBase("", "Título de Eleitor")).toBe(true);
    expect(pedeBase("ambiental", "CTPS física (e CTPS digital)")).toBe(true);
    expect(escalaObrigatoria("ambiental")).toBe(true);
    expect(pedeDado("ambiental", "emerg")).toBe(true);
    expect(pedeDado("", "emerg")).toBe(true);
    expect(setoresComEscala()).toBe("Ambiental, QC, HSE e Geólogos de Poço");
  });
  it("Geólogos de Poço: iguais a QC e HSE, sem o Norueguês (NMD) e sem as vacinas", () => {
    expect(setor("geologos")?.nome).toBe("Geólogos de Poço");
    expect(docsDo("geologos")).toEqual(docsDo("qc").filter((n) => n !== "Norueguês / OEUK / ENG1" && n !== VACDOC));
    expect(reqCursos("geologos")).not.toContain("Norueguês / OEUK / ENG1");
    expect(reqCursos("geologos")).toContain("CBSP");
    expect(pedeBase("geologos", VACDOC)).toBe(false);
    expect(pendDocs({ setor: "geologos", docs: [] })).not.toContain(VACDOC);
    expect(pedeBase("geologos", "Comprovante de Residência")).toBe(false);
    expect(docsToveriDo("geologos")).toEqual([]);
    expect(setor("geologos")?.escala).toBe(true);
    expect(escalaObrigatoria("geologos")).toBe(false);
    expect(pedeDado("geologos", "emerg")).toBe(false);
  });
  it("passaporte e PIS são opcionais", () => {
    const p = { setor: "administrativo", docs: [] };
    expect(pendDocs(p)).not.toContain("Nº do PIS");
    expect(pendDocs(p)).not.toContain("Passaporte (se tiver)");
    expect(pendDocs(p).length).toBe(8); // com o ASO
  });
  it("CTF Ibama é opcional no setor ambiental (continua na ficha)", () => {
    expect(docsDo("ambiental")).toContain("CTF Ibama (atualizado)");
    expect(pendDocs({ setor: "ambiental", docs: [] })).not.toContain("CTF Ibama (atualizado)");
    expect(campoObrigatorio(reqInfo("ambiental", []).list, "CTF Ibama (atualizado)")).toBe(false);
  });
  it("Certificado PAM é opcional no setor ambiental", () => {
    expect(pendDocs({ setor: "ambiental", docs: [] })).not.toContain("Certificado PAM");
    expect(campoObrigatorio(reqInfo("ambiental", []).list, "Certificado PAM")).toBe(false);
    expect(curCampo("Certificado PAM")).toBe("Certificado PAM");
  });
  it("vacinação completa com os três comprovantes", () => {
    expect(docFor(vacinas.slice(0, 2), VACDOC)).toBeNull();
    expect(docFor(vacinas, VACDOC)).toEqual({ name: "3 comprovantes na seção Vacinas", virt: true });
    expect(pendDocs({ setor: "administrativo", docs: vacinas })).not.toContain(VACDOC);
  });
  it("Docs Toveri: só Ambiental e Administrativo (não Manutenção Offshore)", () => {
    expect(docsToveriDo("ambiental")).toEqual(DOCS_TOVERI);
    expect(docsToveriDo("administrativo")).toEqual(DOCS_TOVERI);
    expect(docsToveriDo("manutencao")).toEqual([]);
    expect(docsToveriDo("")).toEqual([]);
  });
  it("Docs Toveri: cinco fichas só de anexo, fora das pendências obrigatórias", () => {
    expect(DOCS_TOVERI.length).toBe(5);
    const list = reqInfo("ambiental", []).list;
    DOCS_TOVERI.forEach((n) => expect(campoObrigatorio(list, campoToveri(n))).toBe(false));
    expect(pendDocs({ setor: "ambiental", docs: [] }).some((n) => n.startsWith("Docs Toveri"))).toBe(false);
  });
  it("vacinação completa com um único arquivo dos três comprovantes", () => {
    const unico = [{ campo: VACDOC, name: "vacinas.pdf", fid: "x" }];
    expect(docFor(unico, VACDOC)?.name).toBe("vacinas.pdf");
    expect(pendDocs({ setor: "administrativo", docs: unico })).not.toContain(VACDOC);
    expect(reqInfo("ambiental", unico).sec.vacinas).toBe(0);
  });
  it("conta pendências por seção da ficha", () => {
    expect(reqInfo("ambiental", []).sec).toEqual({ dados: 7, cursos: 4, vacinas: 1 });
    expect(reqInfo("ambiental", [...vacinas, { campo: "CBSP", name: "c.pdf" }]).sec).toEqual({ dados: 7, cursos: 3, vacinas: 0 });
    expect(reqInfo("ambiental", [], true).sec.cursos).toBe(3); // pré-admissão: sem o ASO
    expect(reqInfo("", []).list).toEqual([]);
  });
  it("campos obrigatórios (vacinas contam pelo comprovante)", () => {
    const { list } = reqInfo("administrativo", []);
    expect(campoObrigatorio(list, "Vacina: Covid-19")).toBe(true);
    expect(campoObrigatorio(list, "Nº do PIS")).toBe(false);
    expect(campoObrigatorio(list, "RG / CPF / CNH")).toBe(true);
  });
  it("campo do certificado de cada curso", () => {
    expect(curCampo("ASO")).toBe("ASO");
    expect(curCampo("CBSP")).toBe("CBSP");
    expect(curCampo("MMO - Observação de Mamíferos Marinhos")).toBe("Curso: MMO - Observação de Mamíferos Marinhos");
  });
});

describe("cursos obrigatórios na ficha", () => {
  it("coloca o ASO em primeiro e depois os obrigatórios do setor, na ordem", () => {
    const r = syncReqCur([{ name: "ASO", valid: T }], "ambiental", []);
    expect(r.map((x) => [x.name, !!x.req])).toEqual([
      ["ASO", true],
      ["CBSP", true],
      ["THUET / BOSIET / FOET", true],
      ["Norueguês / OEUK / ENG1", true],
    ]);
  });
  it("ao trocar de setor, descarta obrigatórios vazios e mantém os preenchidos", () => {
    const amb = syncReqCur([], "ambiental", []);
    amb[1].valid = T; // CBSP (o ASO agora é a 1ª linha)
    const adm = syncReqCur(amb, "administrativo", [{ campo: "THUET / BOSIET / FOET", name: "thuet.pdf" }]);
    expect(adm.map((x) => [x.name, !!x.req])).toEqual([
      ["ASO", true],
      ["CBSP", false],
      ["THUET / BOSIET / FOET", false],
    ]);
  });
});

describe("ficha e textos", () => {
  const p: Pessoa = { id: 1, name: esc("Ana & Cia"), role: "Técnica", setor: "ambiental", boat: 1, embark: T, dias: 42, rua: "Rua A", num: "10", cidade: "Macaé", cep: "27900000" };
  it("linhas da ficha", () => {
    const c = Object.fromEntries(campos({ boats: [{ id: 1, name: "Netuno" }] }, p));
    expect(c["Setor"]).toBe("Ambiental");
    expect(c["Barco"]).toBe("Netuno");
    expect(c["Endereço"]).toBe("Rua A, 10 - Macaé - CEP 27900000");
    expect(c["Escala"]).toBe("42 dias a bordo e 42 de folga");
  });
  it("ficha em PDF: dados, cursos e vacinas; documentos só no dossiê", () => {
    const S = { boats: [{ id: 1, name: "Netuno" }], courses: [{ pid: 1, name: "CBSP", valid: T + 30 }, { pid: 1, name: "ASO", valid: T - 2 }, { pid: 2, name: "CBSP", valid: T }] };
    const F = fichaPdf(S, { ...p, vac: { cov: T - 100 }, docs: [{ campo: "CBSP", name: "cbsp.pdf" }] }, T);
    expect(F.nome).toBe("Ana & Cia");
    expect(F.sub).toBe("Ambiental · Técnica");
    const sec = Object.fromEntries(F.secoes.map((s) => [s.titulo, s.linhas]));
    expect(sec["Dados pessoais"]).toContainEqual(["RG", "—"]);
    expect(sec["Cursos e exames"]).toEqual([
      ["ASO", "Validade 11/11/2026 (vencido há 2 dias)"],
      ["CBSP", "Validade 13/12/2026 (vence em 30 dias)"],
    ]);
    expect(sec["Vacinas"][0]).toEqual(["Covid-19", "05/08/2026"]);
    // a ficha sozinha não tem as listas de documentos
    expect(F.secoes.map((s) => s.titulo)).toEqual(["Dados pessoais", "Cursos e exames", "Vacinas"]);
    // no dossiê, as listas entram e cada anexo mostra a página onde começa
    const D = fichaPdf(S, { ...p, docs: [{ campo: "CBSP", name: "cbsp.pdf" }, { name: "outro.png" }] }, T, [3, 5]);
    const dsec = Object.fromEntries(D.secoes.map((s) => [s.titulo, s.linhas]));
    expect(dsec["Documentos obrigatórios do setor"]).toContainEqual(["CBSP", "Anexado"]);
    expect(dsec["Documentos obrigatórios do setor"]).toContainEqual(["Certificado PAM", "Opcional"]);
    expect(dsec["Documentos obrigatórios do setor"]).toContainEqual(["Work Citation", "Pendente"]);
    expect(dsec["Docs Toveri"]).toContainEqual(["Dados Bancários", "Opcional"]);
    const ult = D.secoes.at(-1)!;
    expect(ult.titulo).toBe("Documentos anexados (a seguir, neste dossiê)");
    expect(ult.linhas).toEqual([
      ["CBSP", "cbsp.pdf  ·  página 3"],
      ["Outros", "outro.png  ·  página 5"],
    ]);
  });
  it("Ficha.txt sem escape HTML e com travessão nos vazios", () => {
    const t = fichaTexto({ boats: [] }, p);
    expect(t.split("\n")[0]).toBe("Nome completo: Ana & Cia");
    expect(t).toContain("RG: —");
  });
  it("ordem alfabética sem diferenciar acentos e maiúsculas", () => {
    const l = [{ name: "bruno" }, { name: "Álvaro" }, { name: "Carla" }, { name: "Alice" }, { name: esc("Ângela & Cia") }];
    expect(porNome(l).map((x) => unesc(x.name))).toEqual(["Alice", "Álvaro", "Ângela & Cia", "bruno", "Carla"]);
    expect(l[0].name).toBe("bruno"); // não altera a lista original
    expect(porNome(undefined)).toEqual([]);
  });
  it("escape, iniciais e nome do arquivo", () => {
    expect(esc(`<a href="x">'&'</a>`)).toBe("&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;");
    expect(unesc(esc(`<a href="x">'&'</a>`))).toBe(`<a href="x">'&'</a>`);
    expect(iniciais("  Ana   Maria Ribeiro ")).toBe("AR");
    expect(iniciais("")).toBe("");
    expect(nomeArquivoFicha("José da Silva")).toBe("ficha_Jose_da_Silva.txt");
    expect(nomeArquivoFicha("Ana Fictícia Conceição")).toBe("ficha_Ana_Ficticia_Conceicao.txt");
  });
  it("mensagens de erro de anexo", () => {
    expect(erroArq("a.pdf", new Error("grande"))).toBe("“a.pdf” passa de 20 MB e não foi anexado.");
    expect(erroArq("a.pdf", new Error("x"))).toBe("“a.pdf” não pôde ser guardado neste navegador.");
  });
});

describe("filtro por setor (Embarques e Colaboradores)", () => {
  it("todos, um setor ou sem setor", async () => {
    const { doSetor } = await import("../documentos");
    expect(doSetor("", { setor: "qc" })).toBe(true);
    expect(doSetor("geologos", { setor: "geologos" })).toBe(true);
    expect(doSetor("geologos", { setor: "ambiental" })).toBe(false);
    expect(doSetor("-", { setor: "" })).toBe(true);
    expect(doSetor("-", { setor: "qc" })).toBe(false);
  });
});
