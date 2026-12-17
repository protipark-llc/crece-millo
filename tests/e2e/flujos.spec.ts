import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { register } from "./helpers";

/* Flujos visuales. La marca y los productos son FICTICIOS. */

const bloque = (page: Page, nombre: string) => page.locator(".react-flow__node").filter({ has: page.getByText(nombre, { exact: true }) });
/** Elige un bloque; primero «Ver todo», porque en pantallas pequeñas puede quedar fuera de la vista. */
async function elegir(page: Page, nombre: string) {
  await page.getByRole("button", { name: "Ver todo el flujo" }).click();
  await bloque(page, nombre).click();
}
const panel = (page: Page) => page.locator("[data-panel]");

async function crearFlujo(page: Page, plantilla: RegExp) {
  await page.goto("/comunidad/emprendedores/flujos");
  await page.getByRole("button", { name: plantilla }).click();
  await expect(page).toHaveURL(/flujos\/[0-9a-f-]{36}$/);
}
async function marcaYProducto(page: Page, abrir: (n: string) => Promise<void>, costo: string) {
  await abrir("Marca");
  await panel(page).getByLabel("Nombre de la marca").fill("Marca FICTICIA");
  await panel(page).getByRole("button", { name: "Crear marca" }).click();
  await expect(page.getByText("Marca guardada: versión 1.")).toBeVisible();
  await abrir("Proveedor Dropi");
  await panel(page).getByLabel("Producto", { exact: true }).selectOption("+");
  await panel(page).getByLabel("Nombre del producto nuevo").fill("Producto FICTICIO");
  await panel(page).getByRole("button", { name: "Crear", exact: true }).click();
  await panel(page).getByLabel("Costo de Dropi").fill(costo);
  await panel(page).getByLabel("Existencias").fill("40");
}

test("plantilla 2: precio, aprobación, cambio de costo y deshacer", async ({ page }, info) => {
  await register(page);
  await crearFlujo(page, /Agregar un producto que ya tengo en Dropi/);
  await expect(page.getByText("Siguiente paso.")).toBeVisible();
  await marcaYProducto(page, (n) => elegir(page, n), "20000");

  // Simular no guarda nada.
  await page.getByRole("button", { name: "Simular" }).click();
  await expect(page.getByText(/No se guardó nada ni tuvo costo/)).toBeVisible();
  await expect(bloque(page, "Costos y precio")).toContainText("99.900");
  await page.getByRole("button", { name: "Salir" }).first().click();
  await expect(bloque(page, "Costos y precio")).toContainText("Sin ejecutar");

  await page.getByRole("button", { name: "Play todo" }).click();
  await expect(bloque(page, "Costos y precio")).toContainText(/Precio sugerido \$\s99\.900 · x5,0 · queda \$\s22\.705/, { timeout: 20_000 });
  await expect(bloque(page, "Aprobar precio")).toContainText("Espera tu aprobación");
  await expect(bloque(page, "Producto en Shopify")).toContainText("Aún no disponible");
  await page.screenshot({ path: info.outputPath("lienzo.png") });

  // Se abre solo la decisión; al aprobar, el precio pasa a la ficha del Co-Piloto.
  await panel(page).getByRole("button", { name: "Aprobar" }).click();
  await expect(page.getByText("Aprobado. El precio quedó en la ficha del Co-Piloto.")).toBeVisible();
  await expect(bloque(page, "Aprobar precio")).toContainText("Listo");

  // Cambiar el costo pone en morado lo que sigue.
  await elegir(page, "Proveedor Dropi");
  await panel(page).getByRole("tab", { name: "Configurar" }).click();
  await panel(page).getByLabel("Costo de Dropi").fill("30000");
  for (const n of ["Proveedor Dropi", "Costos y precio", "Aprobar precio"]) await expect(bloque(page, n)).toContainText("Desactualizado");
  await expect(bloque(page, "Marca")).toContainText("Listo");
  await page.screenshot({ path: info.outputPath("desactualizado.png") });

  // Play desde el proveedor vuelve a pedir la aprobación y el historial guarda la diferencia.
  await page.getByRole("button", { name: "Play desde aquí" }).click();
  await expect(bloque(page, "Aprobar precio")).toContainText("Espera tu aprobación", { timeout: 20_000 });
  await elegir(page, "Costos y precio");
  await panel(page).getByRole("tab", { name: "Historial" }).click();
  await expect(panel(page).getByRole("listitem").filter({ hasText: "Versión" })).toHaveCount(2);
  await panel(page).getByText(/diferencias? con la anterior/).click();
  await expect(panel(page).getByText(/Costo: \$\s20\.000 → \$\s30\.000/).first()).toBeVisible();

  // Duplicar con Ctrl+D, eliminar con Supr y deshacer con Ctrl+Z.
  const nodos = page.locator(".react-flow__node");
  await elegir(page, "Costos y precio");
  await page.keyboard.press("Control+d");
  await expect(nodos).toHaveCount(9);
  await page.keyboard.press("Delete");
  await expect(nodos).toHaveCount(8);
  await page.keyboard.press("Control+z");
  await expect(nodos).toHaveCount(9);
  await page.keyboard.press("Control+z");
  await expect(nodos).toHaveCount(8);

  // Arrastrar un bloque y recargar: queda donde se dejó.
  const marca = bloque(page, "Marca");
  const antes = (await marca.boundingBox())!;
  await page.mouse.move(antes.x + 60, antes.y + 25);
  await page.mouse.down();
  await page.mouse.move(antes.x + 60, antes.y - 45, { steps: 8 });
  await page.mouse.up();
  await expect(page.getByText("Guardado", { exact: true })).toBeVisible();
  const puesto = await marca.evaluate((e) => (e as HTMLElement).style.transform);
  await page.reload();
  await expect(marca).toBeVisible();
  expect(await marca.evaluate((e) => (e as HTMLElement).style.transform)).toBe(puesto);
  await expect(bloque(page, "Costos y precio")).toContainText("Listo");
});

test("lienzo: biblioteca, conexiones, reglas, fases y versiones", async ({ page }) => {
  await register(page);
  await crearFlujo(page, /Empezar en blanco/);
  const nodos = page.locator(".react-flow__node");
  await page.getByRole("searchbox", { name: "Buscar bloque" }).fill("costos");
  const origen = page.getByRole("button", { name: "Costos y precio" });
  await origen.dragTo(page.locator(".react-flow__pane"), { targetPosition: { x: 300, y: 200 } });
  await expect(nodos).toHaveCount(1);
  await page.getByRole("searchbox", { name: "Buscar bloque" }).fill("dropi");
  await page.getByRole("button", { name: "Proveedor Dropi" }).first().click();
  await expect(nodos).toHaveCount(2);

  // Conectar desde el panel (camino para teclado y celular).
  await elegir(page, "Costos y precio");
  await expect(panel(page).getByLabel("Conectar Marca con")).toHaveCount(0);
  await panel(page).getByLabel("Conectar Producto u oferta con").selectOption({ label: "Proveedor Dropi" });
  await expect(page.locator(".react-flow__edge")).toHaveCount(1);

  // Play de un bloque que espera a otro lo explica.
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expect(page.getByText("Primero corre «Proveedor Dropi».")).toBeVisible();

  // Plegar una fase la convierte en un solo bloque.
  await page.locator("summary", { hasText: "Fases" }).click();
  await page.getByRole("checkbox", { name: "Producto", exact: true }).uncheck();
  await expect(page.getByText("Fase Producto")).toBeVisible();
  await page.getByRole("button", { name: "Desplegar fase Producto" }).click();
  await expect(bloque(page, "Proveedor Dropi")).toBeVisible();

  // Versiones: guardar, cambiar y volver.
  await page.getByRole("button", { name: /Versi/ }).first().click();
  await page.getByLabel("Nota").fill("Con dos bloques");
  await page.getByRole("button", { name: "Guardar versión" }).click();
  await expect(page.getByText("Con dos bloques")).toBeVisible();
  await page.getByRole("button", { name: "Cerrar", exact: true }).click();
  await elegir(page, "Proveedor Dropi");
  await page.keyboard.press("Delete");
  await expect(nodos).toHaveCount(1);
  await page.getByRole("button", { name: /Versión 1/ }).first().click();
  await page.getByRole("button", { name: "Usar esta" }).click();
  await expect(nodos).toHaveCount(2);
  await expect(page.locator(".react-flow__edge")).toHaveCount(1);
});

test("un precio que rompe las reglas queda bloqueado", async ({ page }) => {
  await register(page);
  await crearFlujo(page, /Agregar un producto que ya tengo en Dropi/);
  await marcaYProducto(page, (n) => elegir(page, n), "20000");
  await elegir(page, "Costos y precio");
  await panel(page).getByLabel("Precio que quieres cobrar").fill("49900");
  await page.getByRole("button", { name: "Play todo" }).click();
  await expect(bloque(page, "Costos y precio")).toContainText("Bloqueado", { timeout: 20_000 });
  await expect(bloque(page, "Aprobar precio")).toContainText("Sin ejecutar");
  await panel(page).getByRole("tab", { name: /Siguientes pasos/ }).click();
  await panel(page).getByRole("button", { name: "Usar sugerido" }).click();
  await expect(bloque(page, "Costos y precio")).toContainText("99.900", { timeout: 20_000 });
});

for (const tema of ["light", "dark"] as const)
  test(`accesibilidad del editor (${tema})`, async ({ page }) => {
    await page.addInitScript((t) => localStorage.setItem("theme", t), tema);
    await page.emulateMedia({ colorScheme: tema });
    await register(page);
    await crearFlujo(page, /Agregar un producto que ya tengo en Dropi/);
    await marcaYProducto(page, (n) => elegir(page, n), "20000");
    await page.getByRole("button", { name: "Play todo" }).click();
    await expect(bloque(page, "Aprobar precio")).toContainText("Espera tu aprobación", { timeout: 20_000 });
    await elegir(page, "Costos y precio");
    await expect(page.getByText("Corrieron", { exact: false })).toBeVisible();
    for (const t of ["Configurar", "Resultado", "Siguientes pasos", "Historial"]) {
      await panel(page).getByRole("tab", { name: t }).click();
      const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
      expect(r.violations.map((v) => `${t}: ${v.id} → ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(" | ")}`)).toEqual([]);
    }
  });

test.describe("celular", () => {
  test.use({ viewport: { width: 390, height: 844 } });
  test("lista de pasos con el mismo Play", async ({ page }, info) => {
    await register(page);
    await crearFlujo(page, /Agregar un producto que ya tengo en Dropi/);
    const pasos = page.getByRole("list", { name: "Pasos del flujo" });
    await expect(pasos.getByRole("listitem")).toHaveCount(8);
    await expect(page.locator(".react-flow")).toHaveCount(0);
    await marcaYProducto(
      page,
      async (n) => {
        if (await panel(page).isVisible()) await panel(page).getByRole("button", { name: "Cerrar panel" }).click();
        await pasos.getByRole("button", { name: new RegExp(`^\\d+\\. ${n}`) }).click();
      },
      "20000",
    );
    await panel(page).getByRole("button", { name: "Cerrar panel" }).click();
    await page.getByRole("button", { name: "Play todo" }).click();
    await expect(panel(page).getByText("¿Apruebas esto?")).toBeVisible({ timeout: 20_000 });
    await panel(page).getByRole("button", { name: "Cerrar panel" }).click();
    await expect(pasos).toContainText("queda $ 22.705");
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    await page.screenshot({ path: info.outputPath("celular.png"), fullPage: true });
  });
});
