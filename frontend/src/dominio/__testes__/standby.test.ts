import { describe, expect, it } from "vitest";
import { formDe, salvarColab, validarColab, type FormColab } from "../cadastros";
import { toDay } from "../datas";
import {
  calc,
  corrigirEmbarque,
  cycle,
  erroCorrecao,
  erroIda,
  etapas,
  idaDasDatas,
  periodos,
  previaRegistro,
  registrarEmbarque,
  situacao,
  situacaoPeriodo,
} from "../escala";
import { planilhaHistorico, pdfHistorico } from "../exportacao";
import { estadoVazio, type Estado } from "../tipos";

const D = (s: string) => toDay(s);

/**
 * Exemplo: translado em 15/11, stand-by de 16/11 a 18/11 (3 dias), embarque em 19/11 com 42 dias a bordo.
 * Último dia a bordo 30/12, folga de 31/12 a 10/02 (42 dias: o stand-by não gera folga), próximo translado 11/02.
 */
const INI = D("2026-11-19");

function estado(): Estado {
  const S = estadoVazio();
  S.people.push({ id: 1, name: "Ana", role: "Técnica", setor: "ambiental", embark: null, dias: null });
  registrarEmbarque(S, 1, INI, 42, null, 1, 0, 3);
  return S;
}

describe("stand-by entre o translado de ida e o embarque", () => {
  it("datas do ciclo: o stand-by fica entre o translado e o embarque e não mexe na folga", () => {
    const e = etapas(INI, 42, 1, 0, 3);
    expect(e.ida).toBe(D("2026-11-15"));
    expect(e.standBy).toBe(D("2026-11-16"));
    expect(e.ultimoBordo).toBe(D("2026-12-30"));
    expect(e.folgaIni).toBe(D("2026-12-31"));
    expect(e.folgaFim).toBe(D("2027-02-10"));
    expect(e.aguardaDesde).toBe(D("2027-02-11"));
    // sem stand-by, as datas continuam as mesmas de antes
    expect(etapas(INI, 42)).toMatchObject({ ida: INI - 1, standBy: INI });
  });

  it("prévia do registro: stand-by conta como trabalhado, sem folga", () => {
    const r = previaRegistro(INI, 42, 1, 0, 3);
    expect(r).toMatchObject({ folga: 42, translado: 1, standBy: 3, trabalhados: 46, ida: D("2026-11-15"), inicioStandBy: D("2026-11-16") });
  });

  it("registro grava sb no embarque e no colaborador; sem stand-by, não grava o campo", () => {
    const S = estado();
    expect(S.hist).toEqual([{ pid: 1, ini: INI, dias: 42, dobra: 0, boat: null, ti: 1, tv: 0, sb: 3 }]);
    expect(S.people[0].sb).toBe(3);
    registrarEmbarque(S, 1, D("2027-02-12"), 42, null);
    expect(S.hist[1]).not.toHaveProperty("sb");
    expect(S.people[0]).not.toHaveProperty("sb");
  });

  it("situação dia a dia: translado, stand-by, a bordo", () => {
    const p = estado().people[0];
    expect(cycle(p, D("2026-11-15"))).toMatchObject({ st: "transit", sentido: "ida" });
    expect(cycle(p, D("2026-11-16"))).toMatchObject({ st: "standby", day: 1, next: INI, days: 3 });
    expect(cycle(p, D("2026-11-18"))).toMatchObject({ st: "standby", day: 3 });
    expect(cycle(p, INI)).toMatchObject({ st: "aboard", day: 1 });
    expect(situacao({ boats: [] }, p, D("2026-11-17"))).toMatchObject({ k: "standby", embarque: INI });
  });

  it("histórico: stand-by entra nos dias trabalhados, não na dobra nem na folga", () => {
    const S = estado();
    const r = calc(S.people[0], S.hist, D("2026-11-01"), D("2027-02-10"));
    expect(r).toMatchObject({ tr: 1, sb: 3, ab: 42, dob: 0, fo: 42 });
    expect(r.dias.filter((d) => d[1] === "Stand-by").map((d) => d[0])).toEqual([D("2026-11-16"), D("2026-11-17"), D("2026-11-18")]);
    const x = periodos(S.people[0], S.hist, D("2026-12-01"))[0];
    expect(x.sb).toBe(3);
    expect(situacaoPeriodo(x, D("2026-11-17"))).toBe("Stand-by");
  });

  it("stand-by com dobra: a dobra continua contando só os dias a bordo", () => {
    const S = estado();
    corrigirEmbarque(S, 1, INI, { ini: INI, dias: 42, dobra: 5, boat: null, ti: 1, tv: 0, sb: 3 });
    const r = calc(S.people[0], S.hist, D("2026-11-01"), D("2027-02-20"));
    expect(r).toMatchObject({ sb: 3, ab: 47, dob: 5, fo: 47 });
  });

  it("exportações mostram o stand-by e somam nos trabalhados", () => {
    const S = estado();
    const R = [calc(S.people[0], S.hist, D("2026-11-01"), D("2027-02-10"))];
    const [, resumo] = planilhaHistorico(S, R)[0];
    expect(resumo[0]).toContain("Dias de stand-by");
    expect(resumo[1]).toEqual(["Ana", "Ambiental", "01/11/2026", "10/02/2027", 42, 0, 1, 3, 46, 42]);
    const pdf = pdfHistorico(S, R)[0];
    expect(pdf.resumo).toContainEqual(["Stand-by", "3"]);
    expect(pdf.resumo).toContainEqual(["Trabalhados", "46"]);
    expect(pdf.linhas[0][1]).toBe("15/11/2026 + stand-by 3 dias");
  });

  it("validação: limite de dias e stand-by maior que o intervalo até o embarque", () => {
    expect(idaDasDatas(INI, D("2026-11-15"), 3)).toBe(1);
    expect(idaDasDatas(INI, null, 3)).toBe(1);
    expect(erroIda(1, 3)).toBeNull();
    expect(erroIda(idaDasDatas(INI, D("2026-11-17"), 3), 3)).toMatch(/não cabem/);
    expect(erroIda(1, 31)).toMatch(/de 0 a 30/);
    expect(erroIda(1, -1)).toMatch(/de 0 a 30/);
    const S = estado();
    expect(erroCorrecao(S, 1, INI, { ini: INI, dias: 42, dobra: 0, boat: null, ti: 1, tv: 0, sb: 40 })).toMatch(/de 0 a 30/);
  });

  it("ficha: stand-by informado nos campos da escala é gravado e volta a aparecer", () => {
    const S = estadoVazio();
    const f = { ...formDe(S, null), nome: "Ana", setor: "ambiental", data: "2026-11-19", dias: "42", ida: "2026-11-15", sb: "3" } as FormColab;
    expect(validarColab(f)).toBeNull();
    const p = salvarColab(S, null, f, [], [], 5000);
    expect(p).toMatchObject({ ti: 1, sb: 3 });
    expect(S.hist[0]).toMatchObject({ ti: 1, sb: 3 });
    expect(formDe(S, p)).toMatchObject({ sb: "3" });
    // sem data de translado: fica no dia anterior ao stand-by
    const g = salvarColab(S, null, { ...f, nome: "Bia", ida: "" }, [], [], 6000);
    expect(etapas(g.embark as number, 42, g.ti, g.tv, g.sb).ida).toBe(D("2026-11-15"));
    // zerar o stand-by tira o campo
    salvarColab(S, p.id, { ...formDe(S, p), sb: "0" }, [], [], 5000);
    expect(S.hist[0]).not.toHaveProperty("sb");
    expect(validarColab({ ...f, ida: "2026-11-18" })).toMatchObject({ campo: "cida" });
    expect(validarColab({ ...f, sb: "50" })).toMatchObject({ campo: "csb" });
  });
});
