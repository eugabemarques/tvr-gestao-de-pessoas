import { describe, expect, it } from "vitest";
import { listaEmails } from "../../dialogos/AvisosEmail";

describe("destinatários dos avisos por e-mail", () => {
  it("aceita um por linha, vírgula, ponto e vírgula ou espaço, sem repetir", () => {
    expect(listaEmails(" A@x.com\nb@x.com; c@x.com, a@x.com  \n\n")).toEqual(["a@x.com", "b@x.com", "c@x.com"]);
    expect(listaEmails("")).toEqual([]);
  });
});
