const carousel = document.querySelector(".main");
const track = document.querySelector(".ribbon");
const slides = [...document.querySelectorAll(".section")];
const indicators = [...document.querySelectorAll(".progress")];
const playback = document.querySelector(".slider-playback");
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
const slideDuration = 6500;
let activeSlide = 0;
let progressFrame;
let touchStart;
let remaining = slideDuration;
let startedAt = 0;
let carouselVisible = false;
let userPaused = false;

function selectSlide(index) {
  stopCarousel();
  indicators[activeSlide].style.removeProperty("--slide-fill");
  remaining = slideDuration;
  activeSlide = (index + slides.length) % slides.length;
  track.style.transform = `translateX(-${activeSlide * 100}%)`;
  slides.forEach((slide, position) => { slide.inert = position !== activeSlide; });
  indicators.forEach((indicator, position) => {
    indicator.setAttribute("aria-pressed", String(position === activeSlide));
  });
  updateCarousel();
}

function stopCarousel() {
  if (progressFrame === undefined) return;
  cancelAnimationFrame(progressFrame);
  progressFrame = undefined;
  remaining = Math.max(0, remaining - (performance.now() - startedAt));
  showProgress(remaining);
}

function showProgress(timeLeft) {
  indicators[activeSlide].style.setProperty("--slide-fill", 1 - timeLeft / slideDuration);
}

function advanceCarousel() {
  const timeLeft = remaining - (performance.now() - startedAt);
  if (timeLeft <= 0) {
    progressFrame = undefined;
    selectSlide(activeSlide + 1);
    return;
  }
  showProgress(timeLeft);
  progressFrame = requestAnimationFrame(advanceCarousel);
}

function updateCarousel() {
  const canPlay = !userPaused && !reducedMotion.matches && !document.hidden &&
    carouselVisible && !carousel.matches(":hover, :focus-within") && !document.querySelector("dialog[open]");
  carousel.classList.toggle("is-paused", !canPlay);
  if (!canPlay) {
    stopCarousel();
    return;
  }
  if (progressFrame !== undefined) return;
  startedAt = performance.now();
  progressFrame = requestAnimationFrame(advanceCarousel);
}

document.querySelector(".slider-previous").addEventListener("click", () => selectSlide(activeSlide - 1));
document.querySelector(".slider-next").addEventListener("click", () => selectSlide(activeSlide + 1));
indicators.forEach((indicator, index) => indicator.addEventListener("click", () => selectSlide(index)));
["mouseenter", "mouseleave", "focusin"].forEach(event => carousel.addEventListener(event, updateCarousel));
carousel.addEventListener("focusout", () => queueMicrotask(updateCarousel));
carousel.addEventListener("touchstart", event => {
  touchStart = event.touches.length === 1 ? event.changedTouches[0] : undefined;
}, { passive: true });
carousel.addEventListener("touchcancel", () => { touchStart = undefined; }, { passive: true });
carousel.addEventListener("touchend", event => {
  const end = event.changedTouches[0];
  if (!touchStart || end.identifier !== touchStart.identifier) return;
  const dx = end.clientX - touchStart.clientX;
  const dy = end.clientY - touchStart.clientY;
  touchStart = undefined;
  if (Math.abs(dx) >= 45 && Math.abs(dx) > Math.abs(dy) * 1.3) selectSlide(activeSlide + (dx < 0 ? 1 : -1));
}, { passive: true });
playback.addEventListener("click", () => {
  userPaused = !userPaused;
  const label = userPaused ? "Возобновить автопрокрутку" : "Приостановить автопрокрутку";
  playback.title = label;
  playback.setAttribute("aria-label", label);
  playback.textContent = userPaused ? "▶" : "Ⅱ";
  updateCarousel();
});
new IntersectionObserver(([entry]) => {
  carouselVisible = entry.isIntersecting;
  updateCarousel();
}).observe(carousel);
const dialogObserver = new MutationObserver(updateCarousel);
document.querySelectorAll(".site-dialog").forEach(dialog => dialogObserver.observe(dialog, { attributes: true, attributeFilter: ["open"] }));
document.addEventListener("visibilitychange", updateCarousel);
reducedMotion.addEventListener("change", updateCarousel);
selectSlide(0);

function goToSection(target) {
  const section = document.querySelector(target);
  if (!section) return;
  section.focus({ preventScroll: true });
  section.scrollIntoView({ behavior: "instant", block: "start" });
}

document.querySelectorAll("[data-scroll-to]").forEach(button => {
  button.addEventListener("click", () => goToSection(button.dataset.scrollTo));
});
document.querySelector("#menu").addEventListener("click", event => {
  if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  goToSection("#product-collections");
});

const cartDialog = document.querySelector("#cart-dialog");
const productDialog = document.querySelector("#product-dialog");
const cartItems = document.querySelector("#cart-items");
const cartTotal = document.querySelector("#cart-total");
const cartCount = document.querySelector(".cart-count");
const toast = document.querySelector("#toast");
const cartKey = "cmf-store-demo-cart-v1";
const maxQuantity = 999;
const cart = loadCart();
let toastTimer;
let activeProductCard = null;

function loadCart() {
  const entries = new Map();
  try {
    const value = JSON.parse(localStorage.getItem(cartKey) || "[]");
    if (Array.isArray(value)) {
      for (const item of value) {
        if (!item || typeof item.id !== "string" || !Number.isSafeInteger(item.quantity) || item.quantity <= 0) continue;
        const card = productCard(item.id);
        if (!card) continue;
        const options = [...card.querySelectorAll(".color")];
        const color = options.find(option => option.dataset.color === item.color)?.dataset.color ?? selectedColor(card);
        const key = `${item.id}:${color}`;
        const quantity = Math.min(maxQuantity, item.quantity + (entries.get(key)?.quantity ?? 0));
        entries.set(key, { id: item.id, color, quantity });
      }
    }
  } catch {
    // A blocked or unreadable local store starts with an empty cart.
  }
  return [...entries.values()];
}

function saveCart() {
  try {
    localStorage.setItem(cartKey, JSON.stringify(cart));
  } catch {
    announce("Корзина сохранится только до закрытия этой вкладки.");
  }
}

function productCard(id) {
  return document.querySelector(`[data-product-id="${CSS.escape(id)}"]`);
}

function selectedColor(card) {
  return card.querySelector(".color[aria-pressed='true']")?.dataset.color || "default";
}

function colorName(color) {
  return ({ white: "Белый", black: "Чёрный", gray: "Серый", orange: "Оранжевый" })[color] || "Стандартный";
}

function productDetails(card) {
  return {
    id: card.dataset.productId,
    color: selectedColor(card),
  };
}

function addToCart(card) {
  const product = productDetails(card);
  const existing = cart.find((item) => item.id === product.id && item.color === product.color);
  if (existing?.quantity === maxQuantity) {
    announce("Достигнут предел количества для этого товара.");
    return;
  }
  if (existing) existing.quantity += 1;
  else cart.push({ ...product, quantity: 1 });
  saveCart();
  renderCart();
  announce(`${card.dataset.productName} добавлен в корзину`);
}

function renderCart(focus) {
  const totalQuantity = cart.reduce((sum, item) => sum + item.quantity, 0);
  cartCount.textContent = String(totalQuantity);
  cartCount.hidden = totalQuantity === 0;
  document.querySelector(".shop").setAttribute("aria-label", totalQuantity ? `Открыть корзину, товаров: ${totalQuantity}` : "Открыть корзину");
  cartItems.replaceChildren();

  if (cart.length === 0) {
    const empty = document.createElement("p");
    empty.className = "cart-empty";
    empty.textContent = "Корзина пока пуста. Выберите товар и цвет.";
    const collection = document.createElement("a");
    collection.href = "#product-collections";
    collection.textContent = "К коллекции";
    collection.addEventListener("click", event => {
      event.preventDefault();
      cartDialog.close();
      goToSection("#product-collections");
    });
    cartItems.append(empty, collection);
  }

  let total = 0;
  cart.forEach((item, index) => {
    const card = productCard(item.id);
    const name = card.dataset.productName;
    const price = Number(card.dataset.productPrice);
    total += price * item.quantity;

    const row = document.createElement("div");
    row.className = "cart-item";
    const copy = document.createElement("div");
    copy.className = "cart-item-copy";
    const title = document.createElement("strong");
    title.textContent = name;
    const meta = document.createElement("span");
    meta.textContent = `${colorName(item.color)} · ${price.toLocaleString("ru-RU")} ₽ за шт.`;
    copy.append(title, meta);

    const controls = document.createElement("div");
    controls.className = "quantity-controls";
    controls.setAttribute("role", "group");
    controls.setAttribute("aria-label", `${name}, ${colorName(item.color)}`);
    controls.append(
      quantityButton("−", "Уменьшить количество", index, -1),
      Object.assign(document.createElement("span"), { textContent: String(item.quantity), className: "quantity-value" }),
      quantityButton("+", "Увеличить количество", index, 1),
    );
    row.append(copy, controls);
    cartItems.append(row);
  });

  cartTotal.textContent = `${total.toLocaleString("ru-RU")} ₽`;
  document.querySelector("#checkout-button").disabled = cart.length === 0;
  if (focus) {
    const row = cartItems.children[Math.min(focus.index, cart.length - 1)];
    const buttons = row?.querySelectorAll(".quantity-button");
    const button = buttons?.[focus.delta === 1 && !buttons[1].disabled ? 1 : 0] ?? cartItems.querySelector("a");
    button?.focus();
  }
}

function quantityButton(label, accessibleName, index, delta) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "quantity-button";
  button.textContent = label;
  button.setAttribute("aria-label", accessibleName);
  button.disabled = delta === 1 && cart[index].quantity === maxQuantity;
  button.addEventListener("click", () => {
    cart[index].quantity += delta;
    if (cart[index].quantity === 0) cart.splice(index, 1);
    saveCart();
    renderCart({ index, delta });
  });
  return button;
}

function announce(message) {
  toast.textContent = message;
  toast.classList.add("is-visible");
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toast.classList.remove("is-visible"), 2600);
}

document.querySelector(".shop")?.addEventListener("click", () => cartDialog.showModal());
document.querySelectorAll(".product-card").forEach((card) => {
  card.querySelectorAll(".color").forEach((button) => button.addEventListener("click", () => {
    const color = button.dataset.color;
    card.querySelectorAll(".color").forEach((option) => option.setAttribute("aria-pressed", String(option === button)));
    card.querySelectorAll("[data-variant]").forEach((image) => {
      image.hidden = image.dataset.variant !== color;
    });
  }));
  card.querySelector("[data-add-to-cart]")?.addEventListener("click", () => addToCart(card));
  card.querySelector("[data-open-product]")?.addEventListener("click", () => {
    activeProductCard = card;
    document.querySelector("#product-dialog-title").textContent = card.dataset.productName;
    document.querySelector("#product-dialog-description").textContent = card.querySelector(".lor").textContent;
    document.querySelector("#product-dialog-price").textContent = card.querySelector(".price").textContent;
    const choices = document.querySelector("#dialog-colors");
    const colorLabel = document.querySelector("#dialog-color-name");
    const options = [...card.querySelectorAll(".color")];
    choices.replaceChildren();
    function reflectSelection() {
      colorLabel.textContent = colorName(selectedColor(card));
      [...choices.children].forEach((choice, index) => {
        choice.setAttribute("aria-pressed", options[index].getAttribute("aria-pressed"));
      });
    }
    options.forEach((option) => {
      const choice = option.cloneNode(false);
      choice.removeAttribute("id");
      choice.addEventListener("click", () => { option.click(); reflectSelection(); });
      choices.append(choice);
    });
    reflectSelection();
    productDialog.showModal();
  });
});
document.querySelector("#dialog-add-button")?.addEventListener("click", () => {
  if (!activeProductCard) return;
  addToCart(activeProductCard);
  productDialog.close();
});
document.querySelector("#checkout-button")?.addEventListener("click", () => {
  document.querySelector("#cart-note").textContent = "Это учебная витрина: заказ и оплата не отправляются.";
});

[cartDialog, productDialog].forEach((dialog) => dialog?.addEventListener("click", (event) => {
  if (event.target === dialog) dialog.close();
}));

window.addEventListener("storage", event => {
  if (event.storageArea !== localStorage || (event.key !== cartKey && event.key !== null)) return;
  const active = document.activeElement;
  const controls = active?.closest(".quantity-controls");
  const focus = controls
    ? { index: [...cartItems.children].indexOf(controls.parentElement), delta: active === controls.lastElementChild ? 1 : -1 }
    : undefined;
  cart.splice(0, cart.length, ...loadCart());
  renderCart(focus);
});

renderCart();
