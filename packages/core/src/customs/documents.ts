/**
 * The paperwork a cross-border parcel needs before it can clear, by the
 * declaration tier it travels under. A planning checklist for the desk clerk,
 * not a legal opinion.
 */

import type { RegimeTier } from "./regime.js";

export function customsDocuments(tier: RegimeTier): string[] {
  const documents = [
    "Guía de remesa expresa emitida por la empresa courier",
    "Comprobante de pago del vendedor (factura o recibo)",
    "Cédula de identidad o RUC del destinatario",
    `Declaración simplificada ${tier}`,
    "Constancia de pago del IVA (10% o 5% según el ítem)",
  ];
  if (tier !== "IRE2") documents.push("Constancia de pago de tributos aduaneros");
  if (tier === "IRE4") documents.push("Despachante de aduanas habilitado");
  return documents;
}
