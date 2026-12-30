import { describe, expect, it } from "vitest";
import { toDay } from "../datas";
import { calc, cycle, escalaLivre, fmtProximo, periodos, podeDarDobra, previaRegistro, registrarEmbarque, situacao, situacaoPeriodo } from "../escala";
import { estadoVazio, type Pessoa } from "../tipos";

const D = (s: string) => toDay(s);
// geólogo fictício: embarque 01/12 com 28 dias a bordo (translado de ida 30/11, último dia a bordo 28/12)
const G = (x: Partial<Pessoa> = {}): Pessoa => ({ id: 1, name: "Gaspar", role: "Geólogo", setor: "geologos", embark: D("2026-12-01"), dias: 28, ...x });

describe("escala livre (Geólogos de Poço): embarque a embarque", () => {
  it("só Geólogos de Poço têm escala livre", () => {
    expect(escalaLivre(G())).toBe(true);
    expect(escalaLivre({ setor: "ambiental" })).toBe(false);
    expect(escalaLivre({ setor: "qc" })).toBe(false);
    expect(escalaLivre(null)).toBe(false);
  });
  it("a bordo: sem próximo embarque previsto", () => {
    const c = cycle(G(), D("2026-12-10"));
    expect(c).toMatchObject({ st: "aboard", day: 10, L: 28, livre: true, end: D("2026-12-28") });
    expect(c.next).toBe(Infinity);
    expect(fmtProximo(c.next)).toBe("—");
  });
  it("antes do embarque: o próximo é o embarque informado", () => {
    expect(cycle(G(), D("2026-11-25"))).toMatchObject({ st: "future", next: D("2026-12-01"), days: 6 });
    expect(cycle(G(), D("2026-11-30"))).toMatchObject({ st: "transit", sentido: "ida" });
  });
  it("depois do embarque: aguardando embarque, sem folga calculada (mesmo meses depois)", () => {
    for (const d of ["2026-12-29", "2027-03-15", "2028-01-01"]) {
      const c = cycle(G(), D(d));
      expect(c.st).toBe("wait");
      expect(c.livre).toBe(true);
      expect(c.next).toBe(Infinity);
      expect(podeDarDobra(c)).toBe(false);
      const z = situacao({ boats: [] }, G(), D(d));
      expect(z.k).toBe("aguardando");
    }
  });
  it("dobra só a bordo ou no translado de volta", () => {
    expect(podeDarDobra(cycle(G(), D("2026-12-20")))).toBe(true);
    expect(podeDarDobra(cycle(G({ tv: 1 }), D("2026-12-29")))).toBe(true);
  });
  it("histórico: sem dias de folga e sem embarques previstos", () => {
    const S = estadoVazio();
    S.people.push(G());
    registrarEmbarque(S, 1, D("2026-12-01"), 28, null);
    const per = periodos(S.people[0], S.hist, D("2027-12-31"));
    expect(per.length).toBe(1);
    expect(per[0].src).toBe("Registrado");
    const r = calc(S.people[0], S.hist, null, D("2027-12-31"));
    expect(r.ab).toBe(28);
    expect(r.tr).toBe(1);
    expect(r.fo).toBe(0);
    expect(situacaoPeriodo(per[0], D("2027-01-05"))).toBe("Concluído");
  });
  it("novo embarque registrado depois de um tempo em terra", () => {
    const S = estadoVazio();
    S.people.push(G());
    registrarEmbarque(S, 1, D("2026-12-01"), 28, null);
    registrarEmbarque(S, 1, D("2027-02-15"), 21, null);
    const per = periodos(S.people[0], S.hist, D("2027-12-31"));
    expect(per.map((x) => [x.ini, x.dias])).toEqual([
      [D("2026-12-01"), 28],
      [D("2027-02-15"), 21],
    ]);
    expect(cycle(S.people[0], D("2027-02-20"))).toMatchObject({ st: "aboard", day: 6, L: 21 });
    expect(calc(S.people[0], S.hist, null, D("2027-12-31")).fo).toBe(0);
  });
  it("prévia do registro: sem folga", () => {
    const r = previaRegistro(D("2026-12-01"), 28, 1, 0, 0, true);
    expect(r.folga).toBe(0);
    expect(r.trabalhados).toBe(29);
    expect(r.aguardaDesde).toBe(D("2026-12-29"));
  });
  it("os outros setores têm folga, mas também não preveem embarques", () => {
    const amb = G({ setor: "ambiental" });
    expect(cycle(amb, D("2026-12-29")).st).toBe("rest");
    expect(cycle(amb, D("2026-12-29")).next).toBe(Infinity);
    expect(cycle(amb, D("2027-06-01")).st).toBe("wait");
    expect(periodos(amb, [], D("2027-12-31")).length).toBe(1);
  });
});
