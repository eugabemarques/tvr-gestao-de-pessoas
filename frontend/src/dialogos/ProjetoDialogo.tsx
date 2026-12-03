/** Diálogo de projeto: nome, setor, situação (ativo/encerrado) e observações. */
import { useState } from "react";
import { Dialogo } from "../componentes/Comuns";
import { SETORES } from "../dominio/documentos";
import { ligadosAoProjeto, projeto, removerProjeto, salvarProjeto, validarProjeto } from "../dominio/projetos";
import { unesc } from "../dominio/texto";
import { loja, perfil, toast, useEstado } from "../loja";

type Fechar = { aoFechar: () => void };

function CorpoProjeto({ id, aoFechar }: Fechar & { id: number | null }) {
  const S = useEstado();
  const pr = projeto(S, id);
  const [nome, setNome] = useState(pr ? unesc(pr.name) : "");
  const [st, setSt] = useState(pr ? pr.setor : "");
  const [ativo, setAtivo] = useState(pr ? !pr.enc : true);
  const [obs, setObs] = useState(pr ? unesc(pr.obs || "") : "");
  const [err, setErr] = useState("");
  const [confirmar, setConfirmar] = useState(false);
  const pedit = pr ? pr.id : null;

  const salvar = () => {
    const f = { nome, setor: st, ativo, obs };
    const e = validarProjeto(S, pedit, f);
    if (e) {
      setErr(e.erro);
      document.getElementById(e.campo)?.focus();
      return;
    }
    loja.mutar((E) => salvarProjeto(E, pedit, f));
    aoFechar();
    toast(pedit ? "Projeto atualizado." : "Projeto adicionado.");
  };
  const remover = () => {
    if (pedit == null) return;
    if (!confirmar) {
      setConfirmar(true);
      const k = ligadosAoProjeto(S, pedit);
      setErr((k ? (k > 1 ? k + " colaboradores estão" : "1 colaborador está") + " neste projeto: os cadastros não mudam, só passam a aparecer sem projeto. " : "") + "Para só tirá-lo do painel, marque como encerrado.");
      return;
    }
    loja.mutar((E) => removerProjeto(E, pedit));
    aoFechar();
    toast("Projeto removido.");
  };
  return (
    <>
      <h2 id="t-pj">{pr ? "Editar projeto" : "Novo projeto"}</h2>
      <label>
        Nome
        <input id="pjnome" autoComplete="off" placeholder="Ex.: Pelotas Sul" value={nome} onChange={(e) => setNome(e.target.value)} />
      </label>
      <label>
        Setor
        <select id="pjsetor" value={st} onChange={(e) => setSt(e.target.value)}>
          <option value="">Escolha o setor</option>
          {Object.entries(SETORES).map(([k, s]) => (
            <option key={k} value={k}>
              {s.nome}
            </option>
          ))}
        </select>
      </label>
      <p className="mute" style={{ margin: "-4px 0 12px", fontSize: 13 }}>
        Para pôr alguém no projeto, escolha o projeto na ficha do colaborador (Dados pessoais); a ficha só mostra os projetos do setor dele.
      </p>
      <label>
        Situação
        <select id="pjsit" value={ativo ? "1" : "0"} onChange={(e) => setAtivo(e.target.value === "1")}>
          <option value="1">Ativo (aparece no painel)</option>
          <option value="0">Encerrado</option>
        </select>
      </label>
      <label>
        Observações (opcional)
        <input id="pjobs" autoComplete="off" value={obs} onChange={(e) => setObs(e.target.value)} />
      </label>
      <p id="pjerr" role="alert" style={{ color: "var(--bad)", margin: "0 0 10px", fontWeight: 600 }}>
        {err}
      </p>
      <div className="row">
        <button id="pjsalvar" type="button" onClick={salvar}>
          Salvar
        </button>
        <button className="ghost" id="pjfechar" type="button" onClick={aoFechar}>
          Cancelar
        </button>
        <button className="ghost" id="pjremover" type="button" hidden={!pr || !perfil.admin} onClick={remover}>
          {confirmar ? "Confirmar remoção" : "Remover"}
        </button>
      </div>
    </>
  );
}

export function ProjetoDialogo({ aberto, id, aoFechar }: Fechar & { aberto: boolean; id: number | null }) {
  return (
    <Dialogo aberto={aberto} aoFechar={aoFechar} rotulo="t-pj" foco="#pjnome">
      <CorpoProjeto id={id} aoFechar={aoFechar} />
    </Dialogo>
  );
}
