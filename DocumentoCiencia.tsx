/** Registro de ciência de um comunicado em formato de documento (A4), com prévia, impressão e PDF pelo navegador. */
import { useEffect, useRef, useState } from "react";
import { Dialogo } from "../componentes/Comuns";
import { IcFechar } from "../componentes/Icones";
import type { CienciaComunicado, Comunicado } from "../servidor/api";

const esc = (s: string) => s.replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch] as string);
const br = (s: string) => {
  const so = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (so) return so[3] + "/" + so[2] + "/" + so[1];
  const d = new Date(s);
  return isNaN(+d) ? "" : d.toLocaleDateString("pt-BR");
};
const hora = (s: string) => {
  const d = new Date(s);
  return isNaN(+d) ? "" : d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
};

/** Cores puras do logo. */
const AZUL = "#154a78", VERM = "#ae1c17";

export function documentoCiencia(c: Comunicado, ciencias: CienciaComunicado[], emitente: string, agora = new Date()): string {
  const n = ciencias.length, emissao = br(agora.toISOString()) + ", às " + hora(agora.toISOString());
  const campo = (r: string, v: string, largo = false) => `<div${largo ? ' class="l"' : ""}><dt>${r}</dt><dd>${esc(v)}</dd></div>`;
  const linhas = [...ciencias].sort((a, b) => a.quando.localeCompare(b.quando))
    .map((x, i) => `<tr><td class="n">${i + 1}</td><td><b>${esc(x.nome)}</b></td><td>${esc(x.email)}</td><td>${br(x.quando)}</td><td>${hora(x.quando)}</td></tr>`).join("");
  return `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><title>Registro de ciência - ${esc(c.titulo)}</title><style>
@page{size:A4;margin:16mm 18mm 20mm;@bottom-left{content:"TOVERI  |  Registro de ciência emitido em ${emissao}";font:8.5pt Arial,sans-serif;color:#555}@bottom-right{content:"Página " counter(page) " de " counter(pages);font:8.5pt Arial,sans-serif;color:#555}}
*{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}
html,body{margin:0;background:#fff}body{font:10.5pt/1.5 "Segoe UI",Arial,Helvetica,sans-serif;color:#1c1f24}
@media screen{body{width:210mm;min-height:297mm;padding:16mm 18mm 20mm}}
.top{display:flex;justify-content:space-between;align-items:center}.top img{display:block;height:18mm}
.top p{margin:0;text-align:right;font-size:9pt;line-height:1.45;color:#444}.top b{display:block;font-size:10.5pt;color:${AZUL}}
.fx{display:flex;gap:1.2mm;height:2.2mm;margin:5mm 0 9mm}.fx i{flex:1;background:${AZUL}}.fx i+i{flex:0 0 34mm;background:${VERM}}
h1{margin:0 0 6mm;font-size:18pt;line-height:1.25;color:${AZUL}}
h2{margin:8mm 0 3mm;padding-left:3mm;border-left:1.2mm solid ${VERM};font-size:11.5pt;line-height:1.3;color:${AZUL};break-after:avoid}
dl{display:grid;grid-template-columns:repeat(3,1fr);margin:0;border:.3mm solid #b9c4d0}dl div{padding:2.4mm 3mm;border-right:.3mm solid #b9c4d0;border-top:.3mm solid #b9c4d0;margin:-.3mm -.3mm 0 0}dl .l{grid-column:1/-1}
dt{font-size:8.5pt;color:#555}dd{margin:0;font-weight:600;overflow-wrap:anywhere}
.tx{margin:0;white-space:pre-wrap;overflow-wrap:anywhere}.nt{margin:0 0 3mm}
table{width:100%;border-collapse:collapse;font-size:10pt}thead{display:table-header-group}tr{break-inside:avoid}
th{padding:2.2mm 2.5mm;background:${AZUL};color:#fff;text-align:left;font-size:9.5pt}td{padding:2.2mm 2.5mm;border-bottom:.3mm solid #b9c4d0;overflow-wrap:anywhere}tbody tr:nth-child(even) td{background:#f1f4f8}.n{width:11mm;text-align:center}td:nth-child(4),td:nth-child(5){white-space:nowrap}
.as{display:grid;grid-template-columns:1.5fr 1fr;gap:14mm;margin-top:24mm;break-inside:avoid}.as div{border-top:.3mm solid #1c1f24;padding-top:2mm;font-size:9.5pt;color:#444}.as b{display:block;color:#1c1f24}
.rs{margin:9mm 0 0;font-size:8.5pt;color:#555;break-inside:avoid}
</style></head><body>
<div class="top"><img src="/logo-cor.png" alt="TOVERI"><p><b>Comunicado interno</b>Emitido em ${emissao}</p></div>
<div class="fx"><i></i><i></i></div>
<h1>Registro de ciência de comunicado</h1>
<dl>${campo("Assunto", c.titulo, true)}${campo("Categoria", c.categoria || "Geral")}${campo("Publicado em", br(c.publicar) + ", às " + hora(c.publicar))}${campo("Vigência", c.expira ? "Até " + br(c.expira) : "Sem data de término")}${campo("Publicado por", c.autor || "Não informado", true)}</dl>
<h2>Texto do comunicado</h2><p class="tx">${esc(c.texto)}</p>
<h2>Confirmações de leitura (${n})</h2>
<p class="nt">${n === 1 ? "A pessoa abaixo confirmou" : "As pessoas abaixo confirmaram"} a leitura deste comunicado no Portal TOVERI, com a própria conta Microsoft da empresa.</p>
<table><thead><tr><th class="n">Nº</th><th>Nome</th><th>E-mail</th><th>Data</th><th>Hora</th></tr></thead><tbody>${linhas}</tbody></table>
<div class="as"><div><b>${esc(emitente)}</b>Responsável pela emissão</div><div>Data</div></div>
<p class="rs">Documento de uso interno. Contém dados pessoais de colaboradores (LGPD): não compartilhe fora da empresa.</p>
</body></html>`;
}

export function DocumentoCiencia({ dados, emitente, aoFechar }: { dados: { comunicado: Comunicado; ciencias: CienciaComunicado[] } | null; emitente: string; aoFechar: () => void }) {
  const caixa = useRef<HTMLDivElement>(null), quadro = useRef<HTMLIFrameElement>(null);
  const [esc_, setEsc] = useState(1);
  const [alt, setAlt] = useState(1123);
  const [html, setHtml] = useState("");
  useEffect(() => {
    if (!dados) return;
    setHtml(documentoCiencia(dados.comunicado, dados.ciencias, emitente));
    const medir = () => caixa.current && setEsc(Math.min(1, caixa.current.clientWidth / 794));
    medir();
    addEventListener("resize", medir);
    return () => removeEventListener("resize", medir);
  }, [dados, emitente]);
  return (
    <Dialogo aberto={!!dados} aoFechar={aoFechar} rotulo="t-doc" className="panel dlg d-dlg">
      <div className="lhead"><h2 id="t-doc">Prévia do documento</h2><button type="button" className="d-im" onClick={() => { quadro.current?.contentWindow?.focus(); quadro.current?.contentWindow?.print(); }}>Imprimir ou salvar em PDF</button><button type="button" className="bell" aria-label="Fechar" onClick={aoFechar}><IcFechar /></button></div>
      <div className="d-cx" ref={caixa} style={{ height: alt * esc_ }}>
        {dados ? <iframe ref={quadro} title="Registro de ciência" srcDoc={html} style={{ height: alt, transform: `scale(${esc_})` }} onLoad={() => { const h = quadro.current?.contentDocument?.documentElement.scrollHeight; if (h) setAlt(Math.max(1123, h)); }} /> : null}
      </div>
    </Dialogo>
  );
}
