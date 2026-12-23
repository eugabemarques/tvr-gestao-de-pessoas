/**
 * Avisos de vencimento por e-mail (só Acesso total): quem recebe (todos os setores ou por setor), prévia dos
 * e-mails de hoje, envio de teste para quem está usando e os últimos envios. A regra e o envio ficam no servidor
 * (AvisosEmail.cs); aqui só se configura e confere.
 */
import { useEffect, useState } from "react";
import { Dialogo } from "../componentes/Comuns";
import { SETORES } from "../dominio/documentos";
import { toast } from "../loja";
import { enviarAvisosAgora, obterAvisosEmail, salvarAvisosEmail, testarAvisosEmail, type ConfigAvisosEmail, type DestinatariosAvisos, type PreviaAvisos } from "../servidor/api";

const TODOS = "_todos";

/** Texto do campo → lista de e-mails (separados por linha, vírgula, ponto e vírgula ou espaço). */
export const listaEmails = (s: string): string[] => [...new Set(s.split(/[\s,;]+/).map((x) => x.trim().toLowerCase()).filter(Boolean))];

function paraTexto(d: DestinatariosAvisos): Record<string, string> {
  const t: Record<string, string> = { [TODOS]: d.todos.join("\n") };
  for (const k of Object.keys(SETORES)) t[k] = (d.setores[k] || []).join("\n");
  return t;
}

const contarItens = (p: PreviaAvisos) => new Set(p.flatMap((m) => m.itens.map((i) => i.colaborador + "|" + i.curso + "|" + i.validade))).size;

/** Tabela de prévia: para quem vai e os itens de cada e-mail. */
function TabelaPrevia({ id, previa }: { id: string; previa: PreviaAvisos }) {
  const n = contarItens(previa);
  return (
    <>
      <p className="mute" id={id + "-resumo"}>
        {previa.length + (previa.length === 1 ? " e-mail, " : " e-mails, ") + n + (n === 1 ? " item." : " itens.")}
      </p>
      <div className="scroll">
        <table id={id}>
          <thead>
            <tr>
              <th>Para</th>
              <th>Itens</th>
            </tr>
          </thead>
          <tbody>
            {previa.map((m) => (
              <tr key={m.para}>
                <td>{m.para}</td>
                <td>
                  {m.itens.map((i, j) => (
                    <div key={j}>
                      <b>{i.colaborador}</b> · {i.curso} · <span className={i.situacao === "Vence hoje" ? "c-bad" : "mute"}>{i.situacao}</span>
                    </div>
                  ))}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

export function AvisosEmail({ aberto, aoFechar }: { aberto: boolean; aoFechar: () => void }) {
  const [cfg, setCfg] = useState<ConfigAvisosEmail | null>(null);
  const [texto, setTexto] = useState<Record<string, string>>({});
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [confirmarEnvio, setConfirmarEnvio] = useState(false);

  const carregar = async () => {
    try {
      const c = await obterAvisosEmail();
      setCfg(c);
      setTexto(paraTexto(c.destinatarios));
      setErro("");
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível carregar.");
    }
  };
  useEffect(() => {
    if (aberto) void carregar();
    setConfirmarEnvio(false);
  }, [aberto]);

  const salvar = async () => {
    setOcupado(true);
    try {
      const setores: Record<string, string[]> = {};
      for (const k of Object.keys(SETORES)) setores[k] = listaEmails(texto[k] || "");
      await salvarAvisosEmail({ todos: listaEmails(texto[TODOS] || ""), setores });
      toast("Destinatários dos avisos salvos.");
      await carregar();
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível salvar.");
    } finally {
      setOcupado(false);
    }
  };

  const teste = async () => {
    setOcupado(true);
    try {
      const r = await testarAvisosEmail();
      toast("E-mail de teste enviado para " + r.enviado + " (" + r.itens + (r.itens === 1 ? " item)." : " itens)."));
      await carregar();
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível enviar o teste.");
    } finally {
      setOcupado(false);
    }
  };

  // Reserva do envio automático: 1º clique pede confirmação; o 2º manda o resumo para todos os destinatários.
  const enviarAgora = async () => {
    if (!confirmarEnvio) {
      setConfirmarEnvio(true);
      return;
    }
    setConfirmarEnvio(false);
    setOcupado(true);
    try {
      const r = await enviarAvisosAgora();
      if (r.falhas.length) setErro("Não enviado para: " + r.falhas.map((f) => f.para + " (" + f.erro + ")").join("; "));
      else setErro("");
      toast("Resumo enviado para " + r.enviados + (r.enviados === 1 ? " pessoa" : " pessoas") + " (" + r.itens + (r.itens === 1 ? " item)." : " itens)."));
      await carregar();
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível enviar.");
    } finally {
      setOcupado(false);
    }
  };

  const campo = (k: string, rotulo: string, dica: string) => (
    <label key={k}>
      {rotulo}
      <span className="mute aviso-dica">{dica}</span>
      <textarea
        id={"aem-" + k}
        rows={3}
        spellCheck={false}
        placeholder={"nome@" + (cfg?.dominio || "toveri.com.br")}
        value={texto[k] || ""}
        onChange={(e) => setTexto((t) => ({ ...t, [k]: e.target.value }))}
      />
    </label>
  );

  return (
    <Dialogo aberto={aberto} aoFechar={aoFechar} rotulo="t-aem" className="panel dlg dlg-avisos">
      <h2 id="t-aem">Avisos por e-mail</h2>
      <p className="mute" style={{ marginTop: 0 }}>
        Toda <b>segunda-feira</b>, às {cfg?.hora ?? 10}h, cada pessoa abaixo recebe o resumo semanal com os cursos, ASO e Norueguês dos setores que acompanha que já
        venceram ou vencem nos próximos 90 dias. De terça a sexta, só sai e-mail quando algo <b>vence no dia</b>: um alerta &ldquo;Vence hoje&rdquo;, em destaque. Na sexta, o
        alerta já inclui o que vence no sábado e no domingo; no fim de semana não sai e-mail.
      </p>
      {cfg && !cfg.remetente ? (
        <p className="ferr" id="aem-desligado">
          Envio ainda desligado no servidor (falta configurar a caixa remetente). Dá para cadastrar os destinatários e ver a prévia.
        </p>
      ) : cfg ? (
        <p className="mute" id="aem-remetente">
          Enviado por <b>{cfg.remetente}</b>.
        </p>
      ) : null}
      {erro ? (
        <p className="ferr" role="alert">
          {erro}
        </p>
      ) : null}
      {cfg ? (
        <>
          <div className="g2 aviso-campos">
            {campo(TODOS, "Todos os setores", "Recebe os avisos de todos os colaboradores")}
            {Object.entries(SETORES).map(([k, s]) => campo(k, s.nome, "Só colaboradores do setor " + s.nome))}
          </div>
          <p className="mute" style={{ fontSize: 12 }}>
            Um e-mail por linha (ou separados por vírgula). Só e-mails @{cfg.dominio}.
          </p>
          <div className="row" style={{ flexWrap: "wrap" }}>
            <button type="button" id="aem-salvar" disabled={ocupado} onClick={() => void salvar()}>
              Salvar destinatários
            </button>
            <button type="button" className="ghost" id="aem-teste" disabled={ocupado || !cfg.remetente} onClick={() => void teste()} title="Envia para você o resumo semanal com os dados de hoje, de todos os setores">
              Enviar teste para mim
            </button>
            <button
              type="button"
              className={confirmarEnvio ? undefined : "ghost"}
              id="aem-agora"
              disabled={ocupado || !cfg.remetente}
              onClick={() => void enviarAgora()}
              title="Se o envio automático falhar: manda agora o resumo semanal, com os dados de hoje, para todos os destinatários"
            >
              {confirmarEnvio ? "Confirmar envio para todos" : "Enviar resumo agora para todos"}
            </button>
            <button type="button" className="ghost" onClick={aoFechar}>
              Fechar
            </button>
          </div>
          {confirmarEnvio ? (
            <p className="mute" id="aem-agora-aviso">
              Vai mandar agora o resumo semanal (vencidos e o que vence em 90 dias) para todos os destinatários cadastrados. Quem receber não recebe de novo o
              automático de hoje. Clique de novo para confirmar.
            </p>
          ) : null}

          <h3 style={{ marginTop: 22 }}>Hoje ({cfg.hoje})</h3>
          {cfg.hojeSegunda ? (
            <p className="mute">Hoje é segunda-feira: sai o resumo semanal abaixo.</p>
          ) : cfg.previa.length ? (
            <>
              <p className="mute">Alerta de vencimento:</p>
              <TabelaPrevia id="aem-previa" previa={cfg.previa} />
            </>
          ) : (
            <p className="mute" id="aem-hoje-nada">
              Nenhum e-mail hoje: nada vencendo (sábado e domingo não há envio).
            </p>
          )}

          <h3 style={{ marginTop: 22 }}>Resumo semanal de segunda, {cfg.semanal}</h3>
          {cfg.previaSemanal.length ? (
            <TabelaPrevia id="aem-semanal" previa={cfg.previaSemanal} />
          ) : (
            <p className="mute">Nenhum item vencido ou vencendo em 90 dias (ou ninguém cadastrado para os setores com vencimento).</p>
          )}

          {cfg.envios.length ? (
            <>
              <h3 style={{ marginTop: 22 }}>Últimos envios</h3>
              <div className="scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Dia</th>
                      <th>Para</th>
                      <th>Itens</th>
                      <th>Situação</th>
                    </tr>
                  </thead>
                  <tbody>
                    {cfg.envios.map((e, i) => (
                      <tr key={i}>
                        <td>{e.dia}</td>
                        <td>{e.para}</td>
                        <td>{e.itens}</td>
                        <td>{e.situacao === "enviado" ? "Enviado" : e.situacao === "manual" ? "Enviado pelo botão" : "Erro" + (e.erro ? ": " + e.erro : "")}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          ) : null}
        </>
      ) : !erro ? (
        <p className="mute">Carregando…</p>
      ) : null}
    </Dialogo>
  );
}
