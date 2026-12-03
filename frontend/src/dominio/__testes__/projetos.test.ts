import { describe, expect, it } from "vitest";
import { toDay } from "../datas";
import { registrarEmbarque } from "../escala";
import { aplicarPatch, diffEstado } from "../patch";
import { equipeDoProjeto, projetosAtivos, projetosOrdenados, removerProjeto, resumoEquipe, salvarProjeto, validarProjeto } from "../projetos";
import { estadoVazio, type Estado } from "../tipos";

const D = (s: string) => toDay(s);
const HOJE = D("2026-12-03");

/** Três do Ambiental na escala (a bordo, de folga, de férias), um do Ambiental sem escala e um do QC na escala. */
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
  it("a equipe são os colaboradores do setor na escala: a bordo primeiro, depois folga e férias", () => {
    const S = estado();
    salvarProjeto(S, null, form("Pelotas Sul", "ambiental"), 1);
    const eq = equipeDoProjeto(S, S.projects![0], HOJE);
    expect(eq.map((x) => [x.p.name, x.z.k])).toEqual([
      ["Bruno", "emb"],
      ["Ana", "folga"],
      ["Carla", "ferias"],
    ]);
    expect(resumoEquipe(eq)).toEqual({ bordo: 1, translado: 0, folga: 1, ferias: 1 });
  });

  it("colaborador novo no setor entra na equipe sem mexer no projeto", () => {
    const S = estado();
    salvarProjeto(S, null, form("QC Norte", "qc"), 1);
    expect(equipeDoProjeto(S, S.projects![0], HOJE).map((x) => x.p.name)).toEqual(["Eva"]);
    S.people.push({ id: 6, name: "Fabio", role: "", setor: "qc", embark: null, dias: null });
    registrarEmbarque(S, 6, D("2026-11-25"), 14, null);
    expect(equipeDoProjeto(S, S.projects![0], HOJE).map((x) => x.p.name)).toEqual(["Eva", "Fabio"]);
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
