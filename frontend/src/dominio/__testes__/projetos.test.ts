import { describe, expect, it } from "vitest";
import { toDay } from "../datas";
import { aplicarPatch, diffEstado } from "../patch";
import { formDe, salvarColab } from "../cadastros";
import { campos } from "../documentos";
import { pessoa, registrarEmbarque } from "../escala";
import { equipeDoProjeto, grupoDe, ligadosAoProjeto, projetosAtivos, projetosDoSetor, projetosOrdenados, removerProjeto, resumoEquipe, salvarProjeto, validarProjeto } from "../projetos";
import { estadoVazio, type Estado } from "../tipos";

const D = (s: string) => toDay(s);
const HOJE = D("2026-12-03");

/** Ambiental: Bruno a bordo, Ana de folga, Carla de férias, Davi sem escala; Eva do QC a bordo. */
function estado(): Estado {
  const S = estadoVazio();
  const add = (id: number, name: string, setor: string) => S.people.push({ id, name, role: "", setor, embark: null, dias: null });
  add(1, "Bruno", "ambiental");
  add(2, "Ana", "ambiental");
  add(3, "Carla", "ambiental");
  add(4, "Davi", "ambiental");
  add(5, "Eva", "qc");
  registrarEmbarque(S, 1, D("2026-11-20"), 28, null); // a bordo hoje
  registrarEmbarque(S, 2, D("2026-11-01"), 28, null); // de folga hoje (a bordo até 28/11)
  registrarEmbarque(S, 3, D("2026-10-01"), 28, null);
  S.people[2].fIni = D("2026-12-01");
  S.people[2].fFim = D("2026-12-10"); // de férias
  registrarEmbarque(S, 5, D("2026-11-20"), 28, null);
  return S;
}

const form = (nome: string, setor: string, ativo = true) => ({ nome, setor, ativo, obs: "" });

describe("projetos", () => {
  it("a equipe são os ligados ao projeto na ficha: a bordo, folga, férias e sem escala por último", () => {
    const S = estado();
    salvarProjeto(S, null, form("Pelotas Sul", "ambiental"), 1);
    salvarProjeto(S, null, form("Rio Grande", "ambiental"), 1);
    const [ps, rg] = S.projects!;
    for (const id of [1, 2, 3, 4]) S.people.find((p) => p.id === id)!.proj = ps.id;
    const eq = equipeDoProjeto(S, ps, HOJE);
    expect(eq.map((x) => [x.p.name, x.z.k])).toEqual([
      ["Bruno", "emb"],
      ["Ana", "folga"],
      ["Carla", "ferias"],
      ["Davi", "none"],
    ]);
    expect(resumoEquipe(eq)).toEqual({ bordo: 1, translado: 0, folga: 1, aguardando: 0, ferias: 1, semEscala: 1 });
    // cada pessoa cai em um grupo da lista do Painel (translado e stand-by juntos)
    expect(eq.map((x) => grupoDe(x.z))).toEqual(["bordo", "folga", "ferias", "semEscala"]);
    expect(grupoDe({ k: "standby" } as never)).toBe("translado");
    // outro projeto do mesmo setor não repete as pessoas
    expect(equipeDoProjeto(S, rg, HOJE)).toEqual([]);
  });

  it("na ficha: só projetos ativos do setor (e o atual); trocar de setor tira o projeto", () => {
    const S = estado();
    salvarProjeto(S, null, form("Pelotas Sul", "ambiental"), 1);
    salvarProjeto(S, null, form("Antigo", "ambiental", false), 1);
    salvarProjeto(S, null, form("QC Norte", "qc"), 1);
    const [ps, antigo, qc] = S.projects!;
    expect(projetosDoSetor(S, "ambiental").map((p) => p.name)).toEqual(["Pelotas Sul"]);
    expect(projetosDoSetor(S, "ambiental", antigo.id).map((p) => p.name)).toEqual(["Antigo", "Pelotas Sul"]);
    expect(projetosDoSetor(S, "")).toEqual([]);

    const f = formDe(S, pessoa(S, 1));
    expect(f.proj).toBe("");
    salvarColab(S, 1, { ...f, proj: String(ps.id) }, [], []);
    expect(pessoa(S, 1)!.proj).toBe(ps.id);
    expect(formDe(S, pessoa(S, 1)).proj).toBe(String(ps.id));
    expect(Object.fromEntries(campos(S, pessoa(S, 1)!))["Projeto"]).toBe("Pelotas Sul");
    // projeto de outro setor não grava
    salvarColab(S, 1, { ...formDe(S, pessoa(S, 1)), proj: String(qc.id) }, [], []);
    expect(pessoa(S, 1)!.proj).toBeUndefined();
  });

  it("remover o projeto não altera os cadastros: quem estava nele só aparece sem projeto", () => {
    const S = estado();
    salvarProjeto(S, null, form("Pelotas Sul", "ambiental"), 1);
    const id = S.projects![0].id;
    S.people[0].proj = id;
    S.people[1].proj = id;
    expect(ligadosAoProjeto(S, id)).toBe(2);
    const antes = JSON.stringify(S.people);
    removerProjeto(S, id);
    expect(S.projects).toEqual([]);
    expect(JSON.stringify(S.people)).toBe(antes);
    expect(formDe(S, S.people[0]).proj).toBe("");
    expect(Object.fromEntries(campos(S, S.people[0]))["Projeto"]).toBe("");
  });

  it("validação: nome obrigatório e único, setor obrigatório", () => {
    const S = estado();
    expect(validarProjeto(S, null, form("", "ambiental"))?.campo).toBe("pjnome");
    expect(validarProjeto(S, null, form("X", ""))?.campo).toBe("pjsetor");
    expect(validarProjeto(S, null, form("X", "inexistente"))?.campo).toBe("pjsetor");
    salvarProjeto(S, null, form("Pelotas Sul", "ambiental"), 1);
    expect(validarProjeto(S, null, form("pelotas sul", "qc"))?.erro).toBe("Já existe um projeto com esse nome.");
    expect(validarProjeto(S, S.projects![0].id, form("Pelotas Sul", "qc"))).toBeNull();
  });

  it("encerrado sai do painel, continua na lista (depois dos ativos) e pode ser removido", () => {
    const S = estado();
    salvarProjeto(S, null, form("B", "ambiental"), 1);
    salvarProjeto(S, null, form("A", "qc", false), 1);
    salvarProjeto(S, null, form("C", "hse"), 1);
    expect(projetosAtivos(S).map((p) => p.name)).toEqual(["B", "C"]);
    expect(projetosOrdenados(S).map((p) => p.name)).toEqual(["B", "C", "A"]);
    const a = S.projects!.find((p) => p.name === "A")!;
    expect(a.enc).toBe(true);
    salvarProjeto(S, a.id, form("A", "qc", true));
    expect(S.projects!.find((p) => p.name === "A")!.enc).toBeUndefined();
    removerProjeto(S, a.id);
    expect(S.projects!.map((p) => p.name)).toEqual(["B", "C"]);
  });

  it("dados antigos sem projetos e patch registro a registro", () => {
    const S = estado();
    expect(projetosAtivos(S)).toEqual([]);
    const antes = JSON.parse(JSON.stringify(S));
    salvarProjeto(S, null, form("Pelotas Sul", "ambiental"), 1);
    const ops = diffEstado(antes, S as never);
    expect(ops).toEqual([{ c: "projects", k: String(S.projects![0].id), v: S.projects![0] }]);
    expect(aplicarPatch(antes, ops).projects).toEqual(S.projects);
  });
});
