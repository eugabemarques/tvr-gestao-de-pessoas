import { describe, expect, it } from "vitest";
import { toDay } from "../datas";
import {
  apagarCompensacao,
  cycle,
  erroCompensacao,
  erroCorrecao,
  erroDobra,
  erroNovoEmbarque,
  etapas,
  folgasNaoGozadas,
  registrarCompensacao,
  registrarEmbarque,
  saldoFolga,
  situacao,
} from "../escala";
import { equipeDoProjeto, resumoEquipe } from "../projetos";
import { estadoVazio, type Estado } from "../tipos";
import { gruposPainel } from "../validade";

const D = (s: string) => toDay(s);

/**
 * Exemplo da documentação: folga do 1º embarque até 25/03/2027; o RH registra o 2º embarque em 16/03 (translado
 * em 15/03) → 11 dias de folga não gozada. O 2º embarque tem folga até 10/06 (aguardando a partir de 11/06).
 */
const FOLGA_FIM = D("2027-03-25");
const INI1 = FOLGA_FIM - 83; // 42 a bordo + 42 de folga
const INI2 = D("2027-03-16");

function estado(): Estado {
  const S = estadoVazio();
  S.people.push({ id: 1, name: "Pessoa Teste", role: "Técnico", setor: "ambiental", proj: 7, embark: null, dias: 42, base: 42 });
  S.projects = [{ id: 7, name: "Projeto Teste", setor: "ambiental" }];
  registrarEmbarque(S, 1, INI1, 42, null);
  registrarEmbarque(S, 1, INI2, 42, null);
  return S;
}

const p = (S: Estado) => S.people[0];
const aguarda2 = etapas(INI2, 42).aguardaDesde;

describe("folga não gozada", () => {
  it("conta a folga interrompida pelo translado de ida do embarque seguinte", () => {
    const S = estado();
    expect(etapas(INI1, 42).folgaFim).toBe(FOLGA_FIM);
    const ng = folgasNaoGozadas(p(S), S.hist);
    expect(ng).toHaveLength(1);
    expect(ng[0]).toMatchObject({ embarque: INI1, convocacao: INI2, ida: D("2027-03-15"), folgaFim: FOLGA_FIM, dias: 11 });
    expect(saldoFolga(S, p(S))).toEqual({ naoGozados: 11, compensados: 0, saldo: 11 });
  });

  it("embarque depois do fim da folga não gera folga não gozada", () => {
    const S = estadoVazio();
    S.people.push({ id: 1, name: "Pessoa Teste", role: "Técnico", embark: null, dias: 42 });
    registrarEmbarque(S, 1, INI1, 42, null);
    registrarEmbarque(S, 1, FOLGA_FIM + 10, 42, null);
    expect(folgasNaoGozadas(p(S), S.hist)).toEqual([]);
  });

  it("escala livre não tem folga não gozada nem compensação", () => {
    const S = estado();
    p(S).setor = "geologos";
    expect(folgasNaoGozadas(p(S), S.hist)).toEqual([]);
    expect(erroCompensacao(S, p(S), aguarda2, 5)).toMatch(/Escala livre/);
  });
});

describe("registro de embarque", () => {
  it("recusa embarque sobreposto ao trabalho de outro registrado", () => {
    const S = estado();
    expect(erroNovoEmbarque(S, 1, INI2 + 10, 42)).toMatch(/sobrepõe/);
    // durante a folga do anterior é permitido (convocação antecipada)
    expect(erroNovoEmbarque(S, 1, aguarda2 - 5, 42)).toBeNull();
    // mesma data: substitui o registro
    expect(erroNovoEmbarque(S, 1, INI2, 42)).toBeNull();
  });

  it("recusa embarque ou correção sobre uma folga compensatória", () => {
    const S = estado();
    registrarCompensacao(S, { pid: 1, ini: aguarda2, dias: 5 });
    expect(erroNovoEmbarque(S, 1, aguarda2 + 3, 42)).toMatch(/folga compensatória/);
    expect(erroNovoEmbarque(S, 1, aguarda2 + 6, 42)).toBeNull();
    // a dobra empurra a folga para cima da compensação
    expect(erroCorrecao(S, 1, INI2, { ini: INI2, dias: 42, dobra: 10, boat: null, ti: 1, tv: 0 })).toMatch(/folga compensatória/);
    expect(erroDobra(S, 1, 1)).toMatch(/folga compensatória/);
    apagarCompensacao(S, 1, aguarda2);
    expect(erroDobra(S, 1, 1)).toBeNull();
  });
});

describe("compensação", () => {
  it("começa quando o colaborador está aguardando embarque e cabe no saldo", () => {
    const S = estado();
    expect(erroCompensacao(S, p(S), aguarda2, 11)).toBeNull();
    expect(erroCompensacao(S, p(S), aguarda2, 12)).toMatch(/11 dias de folga a compensar/);
    expect(erroCompensacao(S, p(S), aguarda2, 0)).toMatch(/pelo menos 1/);
    expect(erroCompensacao(S, p(S), aguarda2 - 1, 3)).toMatch(/folga dele/);
    expect(erroCompensacao(S, p(S), INI2, 3)).toMatch(/embarque de/);
    expect(erroCompensacao(S, p(S), INI1 - 30, 3)).toMatch(/depois da folga de um embarque registrado/);
  });

  it("não cobre um embarque registrado mais à frente (com o translado de ida)", () => {
    const S = estado();
    registrarEmbarque(S, 1, aguarda2 + 6, 42, null); // translado no 5º dia aguardando
    // esse 3º embarque também é fora da folga: não gera folga não gozada
    expect(saldoFolga(S, p(S)).saldo).toBe(11);
    expect(erroCompensacao(S, p(S), aguarda2, 4)).toBeNull();
    expect(erroCompensacao(S, p(S), aguarda2, 6)).toMatch(/cobre o embarque registrado/);
  });

  it("não se sobrepõe a outra compensação e abate do saldo", () => {
    const S = estado();
    registrarCompensacao(S, { pid: 1, ini: aguarda2, dias: 4, obs: "acordo com o projeto" });
    expect(saldoFolga(S, p(S))).toEqual({ naoGozados: 11, compensados: 4, saldo: 7 });
    expect(erroCompensacao(S, p(S), aguarda2 + 2, 3)).toMatch(/Já há uma compensação/);
    expect(erroCompensacao(S, p(S), aguarda2 + 4, 7)).toBeNull();
    expect(erroCompensacao(S, p(S), aguarda2 + 4, 8)).toMatch(/7 dias/);
    expect(apagarCompensacao(S, 1, aguarda2)).toBe(true);
    expect(saldoFolga(S, p(S)).saldo).toBe(11);
    expect(apagarCompensacao(S, 1, aguarda2)).toBe(false);
  });

  it("nos dias compensados aparece como Folga compensatória, depois volta a aguardar", () => {
    const S = estado();
    registrarCompensacao(S, { pid: 1, ini: aguarda2, dias: 5 });
    const c = cycle(p(S), aguarda2 + 1, S.hist, S.comp);
    expect(c.st).toBe("comp");
    expect(c.day).toBe(2);
    expect(c.comp).toEqual({ ini: aguarda2, fim: aguarda2 + 4, dias: 5 });
    const z = situacao(S, p(S), aguarda2 + 4);
    expect(z.k).toBe("compensa");
    if (z.k === "compensa") expect(z.fim).toBe(aguarda2 + 4);
    expect(situacao(S, p(S), aguarda2 + 5).k).toBe("aguardando");
    // sem as compensações, os mesmos dias são "Aguardando embarque"
    expect(cycle(p(S), aguarda2 + 1, S.hist).st).toBe("wait");
  });

  it("antes de um embarque registrado mais à frente, a compensação também aparece", () => {
    const S = estado();
    registrarCompensacao(S, { pid: 1, ini: aguarda2, dias: 3 });
    registrarEmbarque(S, 1, aguarda2 + 10, 42, null);
    const c = cycle(p(S), aguarda2 + 2, S.hist, S.comp);
    expect(c.st).toBe("comp");
    expect(c.next).toBe(aguarda2 + 10);
    expect(cycle(p(S), aguarda2 + 4, S.hist, S.comp).st).toBe("wait");
  });

  it("conta como folga no Painel e na equipe do projeto", () => {
    const S = estado();
    registrarCompensacao(S, { pid: 1, ini: aguarda2, dias: 5 });
    const g = gruposPainel(S, aguarda2 + 1);
    expect(g.pessoas.folga[1].map((x) => x.p.id)).toEqual([1]);
    expect(g.pessoas.ag[1]).toEqual([]);
    const eq = equipeDoProjeto(S, S.projects![0], aguarda2 + 1);
    expect(resumoEquipe(eq).folga).toBe(1);
  });
});
