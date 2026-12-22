/** Waits for a field value or visible text, and shows what was there when it fails. */

async function until(read, wanted, what) {
  const deadline = Date.now() + 5000;
  let actual;
  do {
    actual = await read();
    if (actual.includes(wanted)) return;
    await new Promise((resolve) => { setTimeout(resolve, 50); });
  } while (Date.now() < deadline);
  throw new Error(`${what}: wanted "${wanted}", found "${actual}"`);
}

export const expect = (page, selector) => ({
  toHaveValue: (wanted) => until(() => page.locator(selector).inputValue(), wanted, selector),
  toHaveText: (wanted) => until(() => page.locator(selector).innerText(), wanted, selector),
});
