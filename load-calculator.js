/* All values remain in the visitor's browser. No network requests or storage. */
(function () {
  "use strict";
  const currency = new Intl.NumberFormat("en-US", {style:"currency", currency:"USD"});
  const milesFormat = new Intl.NumberFormat("en-US", {maximumFractionDigits:2});
  document.querySelectorAll("[data-load-profit-calculator]").forEach(function (root) {
    const inputs = Array.from(root.querySelectorAll("[data-profit-input]"));
    const results = {};
    root.querySelectorAll("[data-profit-output]").forEach(function (el) {
      results[el.dataset.profitOutput] = el;
    });
    const status = root.querySelector("[data-profit-status]");
    const primary = root.querySelector(".load-profit-primary");
    const margin = results.profitPerMile.closest(".load-profit-metric");
    function show(values, message, loss) {
      Object.keys(results).forEach(function (key) {
        results[key].textContent = values[key] === undefined ? "—" : values[key];
      });
      status.textContent = message;
      primary.classList.toggle("is-loss", !!loss);
      margin.classList.toggle("is-loss", !!loss);
    }
    function calculate() {
      const n = {};
      let invalid = false;
      inputs.forEach(function (input) {
        const value = input.valueAsNumber;
        const valid = input.validity.valid && Number.isFinite(value) && value >= 0;
        input.setAttribute("aria-invalid", String(!valid));
        if (!valid) invalid = true;
        n[input.dataset.profitInput] = value;
      });
      if (invalid) {
        show({}, "Enter a valid, non-negative number in every field.", false);
        return;
      }
      const miles = n.loaded + n.deadhead;
      if (miles === 0) {
        show({miles:"0 mi"}, "Enter at least some loaded or deadhead miles to calculate profitability.", false);
        return;
      }
      const cost = miles * n.cost;
      const profit = n.revenue - cost;
      const grossPerMile = n.revenue / miles;
      const profitPerMile = profit / miles;
      if (![miles,cost,profit,grossPerMile,profitPerMile].every(Number.isFinite)) {
        show({}, "These figures are too large to calculate. Enter smaller amounts.", false);
        return;
      }
      show({
        miles:milesFormat.format(miles) + " mi",
        revenuePerMile:currency.format(grossPerMile),
        expenses:currency.format(cost),
        profit:currency.format(profit),
        profitPerMile:currency.format(profitPerMile)
      }, profit < 0 ? "Estimated operating loss: revenue does not cover the entered costs." : "", profit < 0);
    }
    inputs.forEach(function (input) { input.addEventListener("input", calculate); });
    root.querySelector("[data-profit-reset]").addEventListener("click", function () {
      inputs.forEach(function (input) { input.value = input.defaultValue; });
      calculate();
    });
    calculate();
  });
}());
