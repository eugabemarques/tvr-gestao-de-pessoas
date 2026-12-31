import { describe, expect, it } from "vitest";
import { marcarRenovacao, marcarResolvido, salvarCurso } from "../cadastros";
import { agruparConclusoes, conclusoes, diaDoAviso, dobrarConclusao, erroDobraConclusao } from "../conclusao";
import { registrarEmbarque } from "../escala";
import { candidatosAoProjeto, mudarProjeto } from "../projetos";
import { estadoVazio, type Estado, type Pessoa, type Projeto } from "../tipos";

const dia = (s: string) => Date.parse(s) / 864e5;
const T = dia("2027-01-06"); // quarta-feira
/** Uma pessoa por fim de embarque (42 dias, barco 1). */
function comFim(...fins: number[]): Estado {
  const S = { ...estadoVazio(), boats: [{ id: 1, name: "Um" }], people: fins.map((_, i) => ({ id: i + 1, name: "P" + (i + 1), role: "", setor: "ambiental" }) as Pessoa) };
  fins.forEach((f, i) => registrarEmbarque(S, i + 1, f - 41, 42, 1));
  return S;
}

describe("aviso de fim de embarque", () => {
  it("aparece 1 dia antes; o que cairia no fim de semana vai para a sexta", () => {
    const sexta = dia("2027-01-08");
    expect(diaDoAviso(dia("2027-01-09"))).toBe(sexta); // termina no sábado
    expect(diaDoAviso(dia("2027-01-10"))).toBe(sexta); // domingo
    expect(diaDoAviso(dia("2027-01-11"))).toBe(sexta); // segunda
    expect(diaDoAviso(dia("2027-01-12"))).toBe(dia("2027-01-11")); // terça
  });
  it("vale de 1 dia antes até 15 dias depois, junta a equipe e some ao ser respondido", () => {
    const S = comFim(T + 2, T + 1, T + 1, T - 15, T - 16);
    const l = conclusoes(S, T);
    expect(l.map((x) => x.p.id)).toEqual([2, 3, 4]);
    expect(agruparConclusoes(l).map((g) => g.itens.length)).toEqual([1, 2]);
    marcarResolvido(S, l[0].key, true);
    expect(conclusoes(S, T).filter((x) => !x.res)).toHaveLength(2);
  });
  it("com a dobra, volta a avisar 1 dia antes do novo fim", () => {
    const S = comFim(T + 1);
    const x = conclusoes(S, T)[0];
    expect(erroDobraConclusao(S, x, 0)).toMatch(/1 a 60/);
    expect(erroDobraConclusao(S, x, 7)).toBeNull();
    dobrarConclusao(S, x, 7, T);
    expect(conclusoes(S, T)).toHaveLength(0);
    expect(conclusoes(S, T + 7)).toHaveLength(1);
  });
});

describe("renovação em andamento", () => {
  it("marca, desmarca e sai sozinha com a validade nova", () => {
    const S = comFim(T);
    S.courses = [{ pid: 1, name: "CBSP", valid: T + 10 }];
    marcarRenovacao(S, "1|CBSP", T + 5);
    expect(S.courses[0].renova).toBe(T + 5);
    marcarRenovacao(S, "1|CBSP", null);
    expect("renova" in S.courses[0]).toBe(false);
    marcarRenovacao(S, "1|CBSP", T + 5);
    salvarCurso(S, "1|CBSP", 1, "CBSP", T + 700, null);
    expect(S.courses[0]).toEqual({ pid: 1, name: "CBSP", valid: T + 700 });
  });
});

describe("adicionar pessoas ao projeto", () => {
  it("só oferece ativos do mesmo setor, e dá para desfazer", () => {
    const S = comFim(T, T, T, T), pr = { id: 9, name: "X", setor: "ambiental" } as Projeto;
    S.people[1].setor = "qc";
    S.people[2].inativo = true;
    S.people[3].proj = 9;
    expect(candidatosAoProjeto(S, pr).map((p) => p.id)).toEqual([1]);
    mudarProjeto(S, [{ pid: 1, proj: 9 }]);
    expect(S.people[0].proj).toBe(9);
    mudarProjeto(S, [{ pid: 1, proj: null }]);
    expect(S.people[0].proj ?? null).toBeNull();
  });
});
