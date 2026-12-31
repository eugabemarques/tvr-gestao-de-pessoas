/** Peças reutilizadas: diálogo nativo, chips de situação e aviso rápido. */
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { sairJanela } from "../movimento";
import { fmt } from "../dominio/datas";
import { doSetor, pendDocs, setor, SETORES } from "../dominio/documentos";
import type { Situacao } from "../dominio/escala";
import { unesc as unescTexto } from "../dominio/texto";
import type { Pessoa } from "../dominio/tipos";
import { ouvirToast } from "../loja";

/** Primeiro filho da janela: roda antes de o conteúdo sair da tela, a tempo de a saída ser animada. */
function AoSair({ janela }: { janela: RefObject<HTMLDialogElement | null> }) {
  useLayoutEffect(() => {
    const d = janela.current;
    return () => sairJanela(d);
  }, [janela]);
  return null;
}

/**
 * <dialog> modal nativo (mantém o ::backdrop do protótipo). O conteúdo só existe
 * enquanto está aberto, então cada abertura começa com o formulário novo.
 */
export function Dialogo(props: {
  aberto: boolean;
  aoFechar: () => void;
  rotulo: string;
  className?: string;
  /** Seletor do elemento que recebe o foco ao abrir. */
  foco?: string;
  selecionar?: boolean;
  /** Fecha ao clicar fora da janela (só para janelas sem formulário, como a pasta do colaborador). */
  fecharFora?: boolean;
  children: ReactNode;
}) {
  const { aberto, aoFechar, rotulo, className = "panel dlg", foco, selecionar, fecharFora, children } = props;
  const ref = useRef<HTMLDialogElement>(null);
  // o clique só fecha se começou e terminou fora (arrastar uma seleção de texto para fora não fecha)
  const comecouFora = useRef(false);
  const fora = (e: { clientX: number; clientY: number }) => {
    const r = ref.current?.getBoundingClientRect();
    return !!r && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom);
  };
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (aberto && !d.open) {
      d.showModal();
      if (foco) {
        const el = d.querySelector<HTMLElement>(foco);
        el?.focus();
        if (selecionar && el instanceof HTMLInputElement) el.select();
      }
    } else if (!aberto && d.open) d.close();
  }, [aberto, foco, selecionar]);
  return (
    <dialog
      ref={ref}
      className={className}
      aria-labelledby={rotulo}
      // Esc: fecha pelo mesmo caminho dos botões (o seletor de arquivo também dispara "cancel", e esse não fecha a janela)
      onCancel={(e) => {
        if (e.target !== ref.current) return;
        e.preventDefault();
        aoFechar();
      }}
      onClose={() => {
        if (aberto) aoFechar();
      }}
      onMouseDown={fecharFora ? (e) => (comecouFora.current = e.target === ref.current && fora(e)) : undefined}
      onClick={
        fecharFora
          ? (e) => {
              if (comecouFora.current && e.target === ref.current && fora(e)) aoFechar();
              comecouFora.current = false;
            }
          : undefined
      }
    >
      {aberto ? <><AoSair janela={ref} />{children}</> : null}
    </dialog>
  );
}

export const Chip = ({ k, children }: { k: string; children: ReactNode }) => <span className={"chip c-" + k}>{children}</span>;

/** Chip e linha de apoio da situação (equivalente ao `status()` do protótipo). */
export function ChipSituacao({ z, semBarco }: { z: Situacao; semBarco?: boolean }) {
  if (z.k === "ferias") return <Chip k="vac">Férias</Chip>;
  if (z.k === "none") return <span className="mute">Sem escala</span>;
  if (z.k === "emb") return <Chip k="sea">{"Embarcado" + (!semBarco && z.barco ? " · " + unescTexto(z.barco) : "")}</Chip>;
  if (z.k === "translado") return <Chip k="warn">{z.sentido === "ida" ? "Translado de ida" : "Translado de volta"}</Chip>;
  if (z.k === "standby") return <Chip k="warn">Stand-by</Chip>;
  if (z.k === "aguardando") return <Chip k="warn">Aguardando embarque</Chip>;
  if (z.k === "compensa") return <Chip k="ok">Folga compensatória</Chip>;
  return <Chip k="ok">Folga</Chip>;
}

export const subSituacao = (z: Situacao): string =>
  z.k === "ferias"
    ? "até " + fmt(z.fim)
    : z.k === "emb"
      ? "até " + fmt(z.fim)
      : z.k === "translado"
        ? z.sentido === "ida"
          ? "embarca em " + fmt(z.embarque)
          : z.c.livre
            ? "volta até " + fmt(z.c.e.volta)
            : "folga a partir de " + fmt(z.c.e.folgaIni)
        : z.k === "standby"
          ? "embarca em " + fmt(z.embarque)
          : z.k === "folga"
            ? Number.isFinite(z.proximo)
              ? "embarca em " + fmt(z.proximo)
              : "até " + fmt(z.c.e.folgaFim)
            : z.k === "aguardando"
              ? Number.isFinite(z.proximo)
                ? "embarca em " + fmt(z.proximo)
                : "desde " + fmt(z.desde) + ", sem embarque registrado"
              : z.k === "compensa"
                ? "até " + fmt(z.fim) + (Number.isFinite(z.proximo) ? " · embarca em " + fmt(z.proximo) : "")
                : "";

/**
 * Filtro por setor (Embarques): "" = todos, "-" = sem setor. Mostra a quantidade de cada setor entre `pessoas`
 * e só os setores com alguém na lista ou com escala de embarque.
 */
export function FiltroSetor({ id, valor, aoMudar, pessoas }: { id: string; valor: string; aoMudar: (v: string) => void; pessoas: Pessoa[] }) {
  const qtd = (k: string) => pessoas.filter((p) => doSetor(k, p)).length;
  const semSetor = qtd("-");
  return (
    <label>
      Setor
      <select id={id} value={valor} onChange={(e) => aoMudar(e.target.value)}>
        <option value="">{"Todos os setores (" + pessoas.length + ")"}</option>
        {Object.entries(SETORES)
          .filter(([k, s]) => s.escala || qtd(k) > 0 || valor === k)
          .map(([k, s]) => (
            <option key={k} value={k}>
              {s.nome + " (" + qtd(k) + ")"}
            </option>
          ))}
        {semSetor || valor === "-" ? <option value="-">{"Sem setor (" + semSetor + ")"}</option> : null}
      </select>
    </label>
  );
}

/** Chip de documentos pendentes do setor. */
export function ChipPendencias({ p }: { p: Pessoa }) {
  if (!setor(p.setor)) return null;
  const n = pendDocs(p).length;
  return <div>{n ? <Chip k="warn">{n + (n > 1 ? " documentos pendentes" : " documento pendente")}</Chip> : <Chip k="ok">Documentos completos</Chip>}</div>;
}

export function Toast() {
  const [m, setM] = useState("");
  const [on, setOn] = useState(false);
  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | undefined;
    const off = ouvirToast((x) => {
      setM(x);
      setOn(true);
      clearTimeout(t);
      // mensagens longas (ex.: lista do que falta no cadastro) ficam mais tempo na tela
      t = setTimeout(() => setOn(false), Math.min(8000, Math.max(2400, x.length * 60)));
    });
    return () => {
      off();
      clearTimeout(t);
    };
  }, []);
  return (
    <div className={"toast" + (on ? " on" : "")} id="toast" role="status">
      {m}
    </div>
  );
}
