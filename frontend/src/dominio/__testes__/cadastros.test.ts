import { describe, expect, it } from "vitest";
import {
  avisoRemoverBarco,
  cadastrosIncompletos,
  cursosPreenchidos,
  formDe,
  pendenciasColab,
  marcarResolvido,
  removerBarco,
  removerColab,
  removerCurso,
  salvarBarco,
  salvarColab,
  salvarCurso,
  validarBarco,
  validarColab,
  validarCurso,
  validarCursosFicha,
  type FormColab,
} from "../cadastros";
import { toDay } from "../datas";
import { estadoVazio, type Estado } from "../tipos";

const T = toDay("2026-11-13");

const valido = (x: Partial<FormColab> = {}): FormColab => ({
  ...formDe(estadoVazio(), null),
  nome: "Ana <Ribeiro>",
  rg: "123",
  cpf: "529.982.247-25",
  mae: "Maria",
  email: "ana@x.com",
  cel: "(22) 99999-0000",
  setor: "administrativo",
  emerg: "João 2299",
  rua: "Rua A",
  num: "1",
  cep: "27900-000",
  ...x,
});

describe("validação da ficha", () => {
  it("aceita uma ficha completa", () => expect(validarColab(valido())).toBeNull());
  it("aceita ficha só com o nome (cadastro incompleto)", () => {
    const f = { ...formDe(estadoVazio(), null), nome: "Ana", setor: "ambiental" };
    expect(validarColab(f)).toBeNull();
    expect(pendenciasColab(f)).toEqual(["RG", "CPF", "nome da mãe", "celular", "contato de emergência", "rua", "número do endereço", "CEP", "escala de embarque"]);
  });
  it("QC, HSE e Geólogos de Poço: escala e contato de emergência opcionais, mas o embarque é gravado quando preenchido", () => {
    for (const setor of ["qc", "hse", "geologos"]) {
      expect(pendenciasColab(valido({ setor }))).toEqual([]);
      expect(pendenciasColab(valido({ setor, emerg: "" }))).toEqual([]);
      const p = salvarColab(estadoVazio(), null, valido({ setor, data: "2026-12-10", dias: "42" }), [], []);
      expect(p.embark).toBe(toDay("2026-12-10"));
      expect(p.dias).toBe(42);
    }
    expect(pendenciasColab(valido({ setor: "administrativo" }))).toEqual([]);
    expect(pendenciasColab(valido({ setor: "ambiental" }))).toEqual(["escala de embarque"]);
    expect(pendenciasColab(valido({ setor: "administrativo", emerg: "" }))).toEqual(["contato de emergência"]);
  });
  it("QC e HSE não pedem endereço (rua, número e CEP); os outros setores pedem", () => {
    const semEndereco = { rua: "", num: "", cep: "" };
    for (const setor of ["qc", "hse", "geologos"]) expect(pendenciasColab(valido({ setor, data: "2026-12-10", dias: "42", ...semEndereco }))).toEqual([]);
    expect(pendenciasColab(valido({ setor: "administrativo", ...semEndereco }))).toEqual(["rua", "número do endereço", "CEP"]);
    expect(pendenciasColab(valido({ setor: "", ...semEndereco }))).toEqual(["setor", "rua", "número do endereço", "CEP"]);
  });
  it("ficha completa não tem pendências", () => expect(pendenciasColab(valido())).toEqual([]));
  it("e-mail é opcional: em branco não é pendência nem impede salvar", () => {
    expect(pendenciasColab(valido({ email: "" }))).toEqual([]);
    expect(validarColab(valido({ email: "" }))).toBeNull();
  });
  it("cadastros incompletos aparecem nos avisos e somem quando completos", () => {
    const S: Estado = estadoVazio();
    const inc = salvarColab(S, null, { ...formDe(S, null), nome: "Bruno" }, [], [], T);
    salvarColab(S, null, valido(), [], [], T);
    const r = cadastrosIncompletos(S);
    expect(r.map((x) => x.pessoa.id)).toEqual([inc.id]);
    expect(r[0].falta).toContain("CPF");
    salvarColab(S, inc.id, valido({ nome: "Bruno" }), [], [], T);
    expect(cadastrosIncompletos(S)).toEqual([]);
  });
  it("ignora linhas de curso em branco", () => {
    const linhas = [{ name: "", valid: null }, { name: "CBSP", valid: T }];
    expect(cursosPreenchidos(linhas)).toEqual([{ name: "CBSP", valid: T }]);
    expect(validarCursosFicha(cursosPreenchidos(linhas))).toBeNull();
  });
  it("cadastro incompleto do setor ambiental é salvo sem escala", () => {
    const S: Estado = estadoVazio();
    const p = salvarColab(S, null, { ...formDe(S, null), nome: "Ana", setor: "ambiental", data: "" }, [], [], T);
    expect(p.embark).toBeNull();
    expect(p.dias).toBeNull();
    expect(S.hist || []).toEqual([]);
  });
  it.each([
    [{ nome: " " }, "cnome", "Informe o nome completo."],
    [{ cpf: "123" }, "ccpf", "O CPF precisa ter 11 números (ou deixe em branco)."],
    [{ pis: "12" }, "cpis", "O PIS precisa ter 11 números (ou deixe em branco)."],
    [{ email: "ana@x" }, "cemail", "Informe um e-mail válido (ou deixe em branco)."],
    [{ cel: "99999-000" }, "ccel", "Informe o celular com DDD (ou deixe em branco)."],
    [{ cep: "123" }, "ccep", "O CEP precisa ter 8 números (ou deixe em branco)."],
    [{ ff: "2026-12-01" }, "cfi", "Informe o início das férias."],
    [{ fi: "2026-12-01" }, "cff", "Informe o fim das férias."],
    [{ fi: "2026-12-10", ff: "2026-12-01" }, "cff", "O fim das férias precisa ser depois do início."],
  ] as [Partial<FormColab>, string, string][])("%o → %s", (x, campo, msg) => {
    expect(validarColab(valido(x))).toEqual({ campo, msg });
  });
  it("linhas de curso incompletas", () => {
    expect(validarCursosFicha([{ name: "", valid: null }])).toMatchObject({ i: 0, semNome: true, msg: "Escolha o curso na linha 1 ou remova a linha." });
    expect(validarCursosFicha([{ name: "CBSP", valid: null, req: true }, { name: "ASO", valid: null }])).toMatchObject({ i: 1, msg: "Informe a validade de ASO." });
    // o opcional que o setor já mostra (Resgate em Altura - Líder) pode ficar em branco
    expect(validarCursosFicha([{ name: "NR 35", valid: null, req: true }, { name: "Resgate em Altura - Líder", valid: null, opc: true }])).toBeNull();
    expect(validarCursosFicha([{ name: "CBSP", valid: null, req: true }])).toBeNull();
  });
});

describe("gravar colaborador", () => {
  it("novo colaborador ambiental: escala, histórico, cursos e escape", () => {
    const S = estadoVazio();
    const p = salvarColab(S, null, valido({ setor: "ambiental", data: "2026-11-01", dias: "42", barco: "" }), [], [{ name: "CBSP", valid: T, req: true }, { name: "PAM", valid: null, req: true }], 5000);
    expect(p).toMatchObject({ id: 5000, name: "Ana &lt;Ribeiro&gt;", embark: toDay("2026-11-01"), dias: 42, dobra: 0, base: 42, boat: null });
    expect(S.hist).toEqual([{ pid: 5000, ini: toDay("2026-11-01"), dias: 42, dobra: 0, boat: null, ti: 1, tv: 0 }]);
    expect(S.courses).toEqual([{ pid: 5000, name: "CBSP", valid: T }]);
    expect(formDe(S, p).nome).toBe("Ana <Ribeiro>");
    // translado padrão: a ficha mostra os campos vazios (= padrão)
    expect(formDe(S, p)).toMatchObject({ ida: "", volta: "" });
  });
  it("translado informado na ficha: grava os dias e volta a mostrar as datas", () => {
    const S = estadoVazio();
    const f = valido({ setor: "ambiental", data: "2026-11-17", dias: "42", ida: "2026-11-15", volta: "2026-12-29" });
    const p = salvarColab(S, null, f, [], [], 5000);
    // ida 2 dias antes; último dia a bordo 28/12, volta 29/12 = 1 dia depois
    expect(p).toMatchObject({ ti: 2, tv: 1 });
    expect(S.hist[0]).toMatchObject({ ti: 2, tv: 1 });
    expect(formDe(S, p)).toMatchObject({ ida: "2026-11-15", volta: "2026-12-29" });
    // edição ajusta o histórico do mesmo embarque
    salvarColab(S, p.id, { ...formDe(S, p), volta: "" }, [], [], 5000);
    expect(S.hist[0]).toMatchObject({ ti: 2, tv: 0 });
  });
  it("Norueguês: a data do exame fica gravada junto com a validade", () => {
    const S = estadoVazio();
    const p = salvarColab(S, null, valido(), [], [{ name: "Norueguês / OEUK / ENG1", valid: toDay("2028-11-20"), exame: toDay("2026-11-20") }, { name: "CBSP", valid: T }], 5000);
    expect(S.courses).toEqual([
      { pid: p.id, name: "Norueguês / OEUK / ENG1", valid: toDay("2028-11-20"), exame: toDay("2026-11-20") },
      { pid: p.id, name: "CBSP", valid: T },
    ]);
    // pelo diálogo da tela Cursos
    salvarCurso(S, p.id + "|Norueguês / OEUK / ENG1", p.id, "Norueguês / OEUK / ENG1", toDay("2029-01-10"), null, toDay("2027-01-10"));
    expect(S.courses[0]).toMatchObject({ valid: toDay("2029-01-10"), exame: toDay("2027-01-10") });
  });
  it("datas de translado erradas não deixam salvar", () => {
    expect(validarColab(valido({ setor: "ambiental", data: "2026-11-17", ida: "2026-11-18" }))).toMatchObject({ campo: "cida" });
    expect(validarColab(valido({ setor: "ambiental", data: "2026-11-17", dias: "42", volta: "2026-12-20" }))).toMatchObject({ campo: "cvolta" });
    expect(validarColab(valido({ setor: "ambiental", data: "2026-11-17", dias: "42", ida: "2026-11-16", volta: "2026-12-29" }))).toBeNull();
  });
  it("setor sem escala não grava embarque; edição zera a dobra se a escala mudar", () => {
    const S: Estado = { ...estadoVazio(), people: [{ id: 1, name: "A", role: "", setor: "ambiental", embark: T, dias: 42, dobra: 7 }] };
    salvarColab(S, 1, valido({ setor: "ambiental", data: "2026-11-13", dias: "42" }), [], []);
    expect(S.people[0].dobra).toBe(7);
    salvarColab(S, 1, valido({ setor: "administrativo" }), [], []);
    expect(S.people[0]).toMatchObject({ embark: null, dias: null, dobra: 0 });
  });
  it("mudar a data na ficha: dentro do embarque atual corrige; depois do fim, vira novo embarque", () => {
    const S = estadoVazio();
    const p = salvarColab(S, null, valido({ setor: "ambiental", data: "2026-09-29", dias: "42" }), [], [], 5000);
    expect(S.hist.map((h) => h.ini)).toEqual([toDay("2026-09-29")]);
    // corrigiu a data (02/10 ainda está dentro do embarque de 29/09): o registro é atualizado
    salvarColab(S, p.id, { ...formDe(S, p), data: "2026-10-02" }, [], [], 5000);
    expect(S.hist).toEqual([{ pid: p.id, ini: toDay("2026-10-02"), dias: 42, dobra: 0, boat: null, ti: 1, tv: 0 }]);
    // próximo embarque (depois do fim do atual): novo registro, o anterior fica
    salvarColab(S, p.id, { ...formDe(S, p), data: "2026-12-26" }, [], [], 5000);
    expect(S.hist.map((h) => h.ini)).toEqual([toDay("2026-10-02"), toDay("2026-12-26")]);
    expect(S.people[0].embark).toBe(toDay("2026-12-26"));
  });
  it("ficha sem histórico (lançada antes): ao salvar, o embarque atual passa a ser registrado", () => {
    const S: Estado = { ...estadoVazio(), people: [{ id: 1, name: "A", role: "", setor: "ambiental", embark: toDay("2026-09-29"), dias: 42, dobra: 0 }] };
    salvarColab(S, 1, { ...formDe(S, S.people[0]) }, [], []);
    expect(S.hist.map((h) => h.ini)).toEqual([toDay("2026-09-29")]);
  });
  it("remover tira a pessoa e os cursos dela", () => {
    const S: Estado = { ...estadoVazio(), people: [{ id: 1, name: "A", role: "" }], courses: [{ pid: 1, name: "ASO", valid: T }] };
    removerColab(S, 1);
    expect(S.people).toEqual([]);
    expect(S.courses).toEqual([]);
  });
});

describe("barcos", () => {
  it("valida nome vazio e repetido", () => {
    const S: Estado = { ...estadoVazio(), boats: [{ id: 1, name: "Netuno &amp; Cia" }] };
    expect(validarBarco(S, null, { nome: "", tipo: "", obs: "" })).toBe("Informe o nome do barco.");
    expect(validarBarco(S, null, { nome: "netuno & cia", tipo: "", obs: "" })).toBe("Já existe um barco com esse nome.");
    expect(validarBarco(S, 1, { nome: "netuno & cia", tipo: "", obs: "" })).toBeNull();
  });
  it("salva, edita e remove deixando a tripulação sem barco", () => {
    const S: Estado = { ...estadoVazio(), people: [{ id: 1, name: "A", role: "", boat: 7 }] };
    salvarBarco(S, null, { nome: "Atlântico", tipo: "PSV", obs: "" }, 7);
    salvarBarco(S, 7, { nome: "Atlântico II", tipo: "PSV", obs: "x" });
    expect(S.boats).toEqual([{ id: 7, name: "Atlântico II", tipo: "PSV", obs: "x" }]);
    expect(avisoRemoverBarco(1)).toBe("1 tripulante ficará sem barco definido.");
    expect(avisoRemoverBarco(2)).toBe("2 tripulantes ficarão sem barco definido.");
    removerBarco(S, 7);
    expect(S.boats).toEqual([]);
    expect(S.people[0].boat).toBeNull();
  });
});

describe("cursos e avisos", () => {
  it("valida e grava curso com certificado", () => {
    const S: Estado = { ...estadoVazio(), people: [{ id: 1, name: "A", role: "" }], courses: [{ pid: 1, name: "CBSP", valid: T }] };
    expect(validarCurso(S, true, false, "", 1, "")).toBe("Escolha o curso.");
    expect(validarCurso(S, true, false, "CBSP", 1, "2027-01-01")).toBe("Este colaborador já tem esse curso cadastrado. Use “Editar” para atualizar a validade.");
    expect(validarCurso(S, true, true, "ASO", 1, "")).toBe("Informe a validade.");
    salvarCurso(S, null, 1, "ASO", T + 10, { name: "aso.pdf", fid: "f1" });
    salvarCurso(S, "1|CBSP", 1, "CBSP", T + 300, null);
    expect(S.courses).toEqual([
      { pid: 1, name: "CBSP", valid: T + 300 },
      { pid: 1, name: "ASO", valid: T + 10 },
    ]);
    expect(S.people[0].docs).toEqual([{ campo: "ASO", name: "aso.pdf", fid: "f1" }]);
    removerCurso(S, "1|ASO");
    expect(S.courses.length).toBe(1);
  });
  it("resolver e reabrir aviso", () => {
    const S = estadoVazio();
    marcarResolvido(S, "k", true);
    expect(S.resolved).toEqual(["k"]);
    marcarResolvido(S, "k", false);
    expect(S.resolved).toEqual([]);
  });
});

describe("colaborador inativo", () => {
  it("inativa e reativa sem perder os dados, e editar a ficha mantém a marcação", async () => {
    const { alternarInativo } = await import("../cadastros");
    const S: Estado = estadoVazio();
    const p = salvarColab(S, null, valido(), [], [], T);
    expect(alternarInativo(S, p.id)?.inativo).toBe(true);
    salvarColab(S, p.id, valido({ cargo: "Técnico" }), [], [], T);
    expect(S.people[0].inativo).toBe(true);
    expect(alternarInativo(S, p.id)?.inativo).toBeUndefined();
    expect(alternarInativo(S, 999)).toBeUndefined();
  });
});
