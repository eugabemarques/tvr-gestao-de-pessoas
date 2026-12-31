import { describe, expect, it } from "vitest";
import { adicionarDobra, barcoDoDia, cycle, dobraECorrecao, erroDobra, registrarEmbarque, situacao } from "../escala";
import { estadoVazio, type Estado, type Pessoa } from "../tipos";

const T = 20000;
/** A bordo do barco 1 há 10 dias (42 dias), com o próximo já registrado no barco 2, daqui a 80 dias. */
function comProximo(ha = 10): { S: Estado; p: Pessoa } {
  const S = { ...estadoVazio(), boats: [{ id: 1, name: "Um" }, { id: 2, name: "Dois" }], people: [{ id: 1, name: "Ana", role: "", setor: "ambiental" } as Pessoa] };
  registrarEmbarque(S, 1, T - ha, 42, 1);
  registrarEmbarque(S, 1, T + 80, 42, 2);
  return { S, p: S.people[0] };
}

describe("próximo embarque registrado com a pessoa ainda no anterior", () => {
  it("continua a bordo, no barco em que está, até o fim do embarque atual", () => {
    const { S, p } = comProximo();
    const z = situacao(S, p, T);
    expect(z.k).toBe("emb");
    if (z.k !== "emb") return;
    expect(z.barco).toBe("Um");
    expect(z.fim).toBe(T + 31);
    expect(z.c.day).toBe(11);
    expect(z.c.next).toBe(T + 80);
    expect(barcoDoDia(S, p, T)).toBe(1);
  });
  it("segue a ordem do ciclo: a bordo, folga, aguardando, translado e a bordo no outro barco", () => {
    const { S, p } = comProximo();
    const em = (d: number) => situacao(S, p, d).k;
    expect([em(T + 31), em(T + 32), em(T + 73), em(T + 74), em(T + 78), em(T + 79), em(T + 80)]).toEqual(["emb", "folga", "folga", "aguardando", "aguardando", "translado", "emb"]);
    expect(barcoDoDia(S, p, T + 80)).toBe(2);
  });
  it("vale também no translado de ida do embarque atual", () => {
    const { S, p } = comProximo(-1);
    const z = situacao(S, p, T);
    expect(z.k).toBe("translado");
    if (z.k === "translado") expect(z.embarque).toBe(T + 1);
  });
  it("com dois embarques à frente, o próximo é o que começa primeiro", () => {
    const { S, p } = comProximo();
    registrarEmbarque(S, 1, T + 200, 42, 1);
    expect(cycle(p, T, S.hist).st).toBe("aboard");
    expect(cycle(p, T, S.hist).next).toBe(T + 80);
    expect(cycle(p, T + 40, S.hist)).toMatchObject({ st: "rest", next: T + 80 });
  });
  it("a dobra vai para o embarque em andamento e não mexe no próximo", () => {
    const { S, p } = comProximo();
    expect(dobraECorrecao(p, T, S.hist)).toBe(true);
    expect(erroDobra(S, 1, 7, T)).toBeNull();
    adicionarDobra(S, 1, 7, T);
    expect(S.hist.map((h) => [h.ini - T, h.dobra])).toEqual([[-10, 7], [80, 0]]);
    expect(p).toMatchObject({ embark: T + 80, dobra: 0, boat: 2 });
    const z = situacao(S, p, T);
    expect(z.k === "emb" && z.fim).toBe(T + 38);
  });
  it("recusa a dobra que invade o próximo embarque", () => {
    const { S } = comProximo();
    expect(erroDobra(S, 1, 50, T)).toMatch(/sobrepõe/);
  });
  it("sem próximo registrado, nada muda", () => {
    const { S, p } = comProximo();
    S.hist = S.hist.slice(0, 1);
    Object.assign(p, { embark: T - 10, boat: 1 });
    expect(cycle(p, T, S.hist)).toMatchObject({ st: "aboard", next: Infinity });
    expect(dobraECorrecao(p, T, S.hist)).toBe(false);
  });
});
