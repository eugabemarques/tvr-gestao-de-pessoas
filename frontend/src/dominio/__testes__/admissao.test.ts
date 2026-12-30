import { describe, expect, it } from "vitest";
import { formDe, salvarColab, validarColab, type FormColab } from "../cadastros";
import { toDay } from "../datas";
import { campos, docsDo, emPreAdmissao, pendDocs, reqCursos, reqInfo, syncReqCur } from "../documentos";
import { estadoVazio } from "../tipos";
import { gruposPainel } from "../validade";

const T = toDay("2026-12-29");
const ficha = (x: Partial<FormColab> = {}): FormColab => ({ ...formDe(estadoVazio(), null), nome: "Pessoa Teste", setor: "ambiental", ...x });

describe("pré-admissão", () => {
  it("só com a marca e sem data de admissão; cadastros antigos (sem nada) contam como admitidos", () => {
    expect(emPreAdmissao({})).toBe(false);
    expect(emPreAdmissao({ pre: true })).toBe(true);
    expect(emPreAdmissao({ pre: true, adm: T })).toBe(false);
    expect(emPreAdmissao({ adm: T })).toBe(false);
  });

  it("o ASO não é cobrado em pré-admissão", () => {
    expect(docsDo("ambiental")).toContain("ASO");
    expect(docsDo("administrativo")).toContain("ASO");
    expect(docsDo("ambiental", true)).not.toContain("ASO");
    expect(reqCursos("ambiental", true)).not.toContain("ASO");
    expect(reqInfo("ambiental", [], true).list).not.toContain("ASO");
    expect(pendDocs({ setor: "ambiental", docs: [], pre: true })).not.toContain("ASO");
    expect(pendDocs({ setor: "ambiental", docs: [] })).toContain("ASO");
    expect(pendDocs({ setor: "ambiental", docs: [], pre: true, adm: T })).toContain("ASO");
  });

  it("a linha do ASO em branco sai dos cursos da ficha, mas um ASO preenchido fica", () => {
    const linhas = syncReqCur([], "ambiental", [], false);
    expect(linhas[0].name).toBe("ASO");
    expect(syncReqCur(linhas, "ambiental", [], true).some((r) => r.name === "ASO")).toBe(false);
    const comAso = [{ name: "ASO", valid: T + 100, req: true }];
    expect(syncReqCur(comAso, "ambiental", [], true).find((r) => r.name === "ASO")?.req).toBe(false);
  });

  it("ASO de quem está em pré-admissão não entra nos cartões do Painel", () => {
    const S = estadoVazio();
    S.people.push({ id: 1, name: "A", role: "", setor: "ambiental", pre: true }, { id: 2, name: "B", role: "", setor: "ambiental" });
    S.courses.push({ pid: 1, name: "ASO", valid: T - 5 }, { pid: 2, name: "ASO", valid: T - 5 });
    expect(gruposPainel(S, T).cursos.av[1].map((c) => c.pid)).toEqual([2]);
  });
});

describe("data de admissão na ficha", () => {
  it("ficha nova pede a data de admissão ou a pré-admissão", () => {
    expect(validarColab(ficha(), true)).toMatchObject({ campo: "cadm" });
    expect(validarColab(ficha({ adm: "2026-12-01" }), true)).toBeNull();
    expect(validarColab(ficha({ pre: true }), true)).toBeNull();
    // ficha já cadastrada (sem os dois) continua salvando
    expect(validarColab(ficha(), false)).toBeNull();
  });

  it("grava a data ou a marca; a data tira a pré-admissão", () => {
    const S = estadoVazio();
    const a = salvarColab(S, null, ficha({ adm: "2026-12-01" }), [], [], 1);
    expect(a.adm).toBe(toDay("2026-12-01"));
    expect(a.pre).toBeUndefined();
    const b = salvarColab(S, null, ficha({ pre: true }), [], [], 2);
    expect(emPreAdmissao(b)).toBe(true);
    expect(formDe(S, b)).toMatchObject({ adm: "", pre: true });
    const c = salvarColab(S, b.id, { ...formDe(S, b), adm: "2027-01-05", pre: true }, [], []);
    expect(c.pre).toBeUndefined();
    expect(emPreAdmissao(c)).toBe(false);
    expect(campos(S, c).find((x) => x[0] === "Admissão")?.[1]).toBe("05/01/2027");
    expect(campos(S, { ...b, pre: true, adm: undefined }).find((x) => x[0] === "Admissão")?.[1]).toBe("Em pré-admissão");
  });
});
