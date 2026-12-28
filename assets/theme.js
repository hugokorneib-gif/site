/* ==========================================================================
   Lumenious — theme scripts (vanilla JS, no dependencies)
   ========================================================================== */
(function () {
  'use strict';

  var cfg = window.themeConfig || { routes: {}, strings: {} };
  var body = document.body;

  function qs(selector, context) { return (context || document).querySelector(selector); }
  function qsa(selector, context) { return Array.prototype.slice.call((context || document).querySelectorAll(selector)); }
  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function shopRoot() {
    return (window.Shopify && window.Shopify.routes && window.Shopify.routes.root) || '/';
  }
  var API = {
    cart: shopRoot() + 'cart.js',
    add: shopRoot() + 'cart/add.js',
    change: shopRoot() + 'cart/change.js',
    update: shopRoot() + 'cart/update.js'
  };

  /* ---------- Money formatting ---------- */
  function formatWithDelimiters(cents, precision, thousands, decimal) {
    if (isNaN(cents) || cents == null) return '0';
    var number = (cents / 100).toFixed(precision);
    var parts = number.split('.');
    var dollars = parts[0].replace(/(\d)(?=(\d\d\d)+(?!\d))/g, '$1' + thousands);
    var dec = parts[1] ? decimal + parts[1] : '';
    return dollars + dec;
  }
  var moneyFormats = {
    amount: function (c) { return formatWithDelimiters(c, 2, ',', '.'); },
    amount_no_decimals: function (c) { return formatWithDelimiters(c, 0, ',', '.'); },
    amount_with_comma_separator: function (c) { return formatWithDelimiters(c, 2, '.', ','); },
    amount_no_decimals_with_comma_separator: function (c) { return formatWithDelimiters(c, 0, '.', ','); },
    amount_with_space_separator: function (c) { return formatWithDelimiters(c, 2, ' ', ','); },
    amount_no_decimals_with_space_separator: function (c) { return formatWithDelimiters(c, 0, ' ', ','); },
    amount_with_apostrophe_separator: function (c) { return formatWithDelimiters(c, 2, "'", '.'); }
  };
  function formatMoney(cents) {
    var fmt = cfg.moneyFormat || '${{amount}}';
    var match = fmt.match(/\{\{\s*(\w+)\s*\}\}/);
    var fn = moneyFormats[match ? match[1] : 'amount'] || moneyFormats.amount;
    return fmt.replace(match ? match[0] : '', fn(cents));
  }

  /* ---------- Toast ---------- */
  var toastTimer = null;
  function showToast(message, isError) {
    var toast = qs('[data-toast]');
    if (!toast) return;
    toast.textContent = message;
    toast.classList.toggle('is-error', !!isError);
    toast.classList.add('is-visible');
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () { toast.classList.remove('is-visible'); }, 3400);
  }

  /* ---------- Overlays ---------- */
  function syncScrollLock() {
    var open = qs('.mobile-menu.is-open, .search-modal.is-open, .cart-drawer.is-open, .lightbox.is-open');
    body.classList.toggle('modal-open', !!open);
  }
  function openOverlay(el) {
    if (!el) return;
    el.classList.add('is-open');
    el.setAttribute('aria-hidden', 'false');
    syncScrollLock();
  }
  function closeOverlay(el) {
    if (!el) return;
    el.classList.remove('is-open');
    el.setAttribute('aria-hidden', 'true');
    syncScrollLock();
  }
  function closeAllOverlays(except) {
    qsa('.mobile-menu.is-open, .search-modal.is-open, .cart-drawer.is-open, .lightbox.is-open').forEach(function (el) {
      if (el !== except) closeOverlay(el);
    });
  }

  /* ---------- Header, drawers, search ---------- */
  function initChrome() {
    var header = qs('[data-site-header]');
    var backToTop = qs('[data-back-to-top]');
    var menu = qs('[data-menu-drawer]');
    var search = qs('[data-search-modal]');

    function onScroll() {
      var y = window.scrollY || window.pageYOffset || 0;
      if (header) header.classList.toggle('is-scrolled', y > 8);
      if (backToTop) backToTop.classList.toggle('is-visible', y > 380);
    }
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();

    if (backToTop) {
      backToTop.addEventListener('click', function () {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
    }

    document.addEventListener('click', function (event) {
      var target = event.target;
      if (target.closest('[data-menu-open]')) {
        event.preventDefault();
        openOverlay(menu);
        return;
      }
      if (target.closest('[data-menu-close]')) {
        closeOverlay(menu);
        return;
      }
      if (target.closest('[data-search-open]')) {
        event.preventDefault();
        closeOverlay(menu);
        openOverlay(search);
        var input = qs('[data-search-input]');
        if (input) window.setTimeout(function () { input.focus(); }, 90);
        return;
      }
      if (target.closest('[data-search-close]')) {
        closeOverlay(search);
        return;
      }
      if (target.closest('[data-cart-close]')) {
        closeOverlay(qs('[data-cart-drawer]'));
        return;
      }
      if (target.closest('[data-cart-open]')) {
        event.preventDefault();
        openCartDrawer();
      }
      if (target === menu) closeOverlay(menu);
      if (target === search) closeOverlay(search);
    });

    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape' || event.key === 'Esc') {
        closeAllOverlays();
      }
    });
  }

  /* ---------- Cart drawer ---------- */
  function cartRequest(url, options) {
    options = options || {};
    var headers = Object.assign({ 'Accept': 'application/json', 'X-Requested-With': 'XMLHttpRequest' }, options.headers || {});
    return fetch(url, Object.assign({}, options, { headers: headers })).then(function (response) {
      return response.json().catch(function () { return {}; }).then(function (data) {
        if (!response.ok) {
          var error = new Error((data && (data.description || data.message)) || 'Request failed');
          error.data = data;
          throw error;
        }
        return data;
      });
    });
  }
  function getCart() { return cartRequest(API.cart, { method: 'GET' }); }

  function updateCartCount(cart) {
    qsa('[data-cart-count]').forEach(function (el) {
      el.textContent = cart.item_count;
      el.hidden = cart.item_count === 0;
    });
    qsa('[data-cart-drawer-count]').forEach(function (el) { el.textContent = cart.item_count; });
  }

  function renderCartDrawer(cart) {
    var bodyEl = qs('[data-cart-drawer-body]');
    var footer = qs('[data-cart-drawer-footer]');
    var subtotal = qs('[data-cart-subtotal]');
    if (!bodyEl) return;
    updateCartCount(cart);
    if (footer) footer.hidden = cart.item_count === 0;
    if (subtotal) subtotal.textContent = formatMoney(cart.total_price);

    if (!cart.item_count) {
      bodyEl.innerHTML = '<div class="cart-drawer__empty"><p>' + escapeHtml(cfg.strings.emptyCart || 'Your cart is empty') + '</p><a class="btn" href="' + escapeHtml(cfg.routes.cart || '/cart') + '">' + escapeHtml(cfg.strings.continueShopping || 'Continue shopping') + '</a></div>';
      return;
    }

    var html = '<div class="cart-drawer__items">';
    cart.items.forEach(function (item) {
      var imageUrl = item.image ? item.image.replace(/(width=)\d+/, '$1=240') : '';
      var image = imageUrl
        ? '<img class="cart-drawer__image" src="' + escapeHtml(imageUrl) + '" alt="' + escapeHtml(item.product_title || '') + '" loading="lazy" width="84" height="84">'
        : '<div class="media-placeholder media-placeholder--lavender" style="min-height:0;height:100%"></div>';
      var variant = item.variant_title && item.variant_title !== 'Default Title'
        ? '<p class="cart-drawer__variant">' + escapeHtml(item.variant_title) + '</p>' : '';
      var props = '';
      if (item.properties) {
        Object.keys(item.properties).forEach(function (key) {
          var value = item.properties[key];
          if (value && key.charAt(0) !== '_') {
            var text = Array.isArray(value) ? value.join(', ') : String(value);
            if (text) props += '<div class="cart-drawer__properties">' + escapeHtml(key) + ': ' + escapeHtml(text) + '</div>';
          }
        });
      }
      var compare = item.original_line_price !== item.final_line_price
        ? ' <s>' + formatMoney(item.original_line_price) + '</s>' : '';
      html += '<div class="cart-drawer__item" data-cart-drawer-item data-key="' + escapeHtml(item.key) + '">' +
        '<a class="cart-drawer__media" href="' + escapeHtml(item.url || '#') + '" tabindex="-1" aria-hidden="true">' + image + '</a>' +
        '<div class="cart-drawer__details">' +
          '<a class="cart-drawer__name" href="' + escapeHtml(item.url || '#') + '">' + escapeHtml(item.product_title || '') + '</a>' +
          variant + props +
          '<div class="cart-drawer__price">' + formatMoney(item.final_line_price) + compare + '</div>' +
        '</div>' +
        '<div class="cart-drawer__side">' +
          '<div class="quantity">' +
            '<button type="button" class="quantity__button" data-cart-drawer-qty="-1" aria-label="' + escapeHtml(cfg.strings.quantity || 'Quantity') + '">&minus;</button>' +
            '<input class="quantity__input" type="number" min="0" value="' + item.quantity + '" data-cart-drawer-qty-input aria-label="' + escapeHtml(cfg.strings.quantity || 'Quantity') + '">' +
            '<button type="button" class="quantity__button" data-cart-drawer-qty="1" aria-label="' + escapeHtml(cfg.strings.quantity || 'Quantity') + '">+</button>' +
          '</div>' +
          '<button type="button" class="cart-drawer__remove" data-cart-drawer-remove>' +
            '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M9 7V4.8h6V7M6.5 7l.8 12.2h9.4L17.5 7M10 10.5v5.5M14 10.5v5.5"></path></svg>' +
            escapeHtml(cfg.strings.remove || 'Remove') +
          '</button>' +
        '</div>' +
      '</div>';
    });
    html += '</div>';
    bodyEl.innerHTML = html;
  }

  function openCartDrawer() {
    var drawer = qs('[data-cart-drawer]');
    if (!drawer) {
      window.location.href = cfg.routes.cart || '/cart';
      return Promise.resolve();
    }
    openOverlay(drawer);
    var bodyEl = qs('[data-cart-drawer-body]');
    if (bodyEl && !bodyEl.getAttribute('data-loaded')) {
      bodyEl.innerHTML = '<div class="cart-drawer__loading"><svg class="icon" viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="12" cy="12" r="9" stroke="currentColor" stroke-opacity=".22" stroke-width="3"></circle><path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" stroke-width="3" stroke-linecap="round"></path></svg></div>';
    }
    return getCart().then(function (cart) {
      renderCartDrawer(cart);
      if (bodyEl) bodyEl.setAttribute('data-loaded', 'true');
    }).catch(function (error) {
      if (bodyEl) bodyEl.innerHTML = '<p style="padding:24px 0;text-align:center">' + escapeHtml((error && error.message) || cfg.strings.error || 'Something went wrong.') + '</p>';
    });
  }

  function changeCartLine(line, quantity, itemEl) {
    if (itemEl) itemEl.classList.add('is-loading');
    return cartRequest(API.change, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ line: line, quantity: quantity })
    }).then(function (cart) {
      renderCartDrawer(cart);
      return cart;
    }).catch(function (error) {
      if (itemEl) itemEl.classList.remove('is-loading');
      showToast((error && error.message) || cfg.strings.error || 'Something went wrong.', true);
    });
  }

  function initCart() {
    var drawerBody = qs('[data-cart-drawer-body]');
    if (drawerBody) {
      drawerBody.addEventListener('click', function (event) {
        var removeBtn = event.target.closest('[data-cart-drawer-remove]');
        var qtyBtn = event.target.closest('[data-cart-drawer-qty]');
        if (!removeBtn && !qtyBtn) return;
        var itemEl = event.target.closest('[data-cart-drawer-item]');
        if (!itemEl) return;
        var key = itemEl.getAttribute('data-key');
        if (removeBtn) {
          changeCartLine(key, 0, itemEl);
          return;
        }
        var input = qs('[data-cart-drawer-qty-input]', itemEl);
        var current = parseInt(input ? input.value : '1', 10) || 0;
        var next = Math.max(0, current + parseInt(qtyBtn.getAttribute('data-cart-drawer-qty'), 10));
        changeCartLine(key, next, itemEl);
      });

      drawerBody.addEventListener('change', function (event) {
        var input = event.target.closest('[data-cart-drawer-qty-input]');
        if (!input) return;
        var itemEl = input.closest('[data-cart-drawer-item]');
        if (!itemEl) return;
        var quantity = Math.max(0, parseInt(input.value, 10) || 0);
        changeCartLine(itemEl.getAttribute('data-key'), quantity, itemEl);
      });
    }

    document.addEventListener('submit', function (event) {
      var form = event.target;
      if (!form.matches || !form.matches('[data-quick-add]')) return;
      event.preventDefault();
      var button = qs('button[type="submit"]', form);
      var label = button ? qs('.btn__label', button) : null;
      var original = label ? label.textContent : '';
      if (button) { button.disabled = true; button.classList.add('is-loading'); }
      if (label) label.textContent = cfg.strings.adding || 'Adding…';
      var data = new FormData();
      data.append('id', form.querySelector('[name="id"]').value);
      data.append('quantity', '1');
      cartRequest(API.add, { method: 'POST', body: data }).then(function () {
        return cfg.cartDrawer ? openCartDrawer() : Promise.resolve();
      }).then(function () {
        if (!cfg.cartDrawer) window.location.href = cfg.routes.cart || '/cart';
      }).catch(function (error) {
        showToast((error && error.message) || cfg.strings.error || 'Something went wrong.', true);
      }).then(function () {
        if (button) { button.disabled = false; button.classList.remove('is-loading'); }
        if (label) label.textContent = original;
      });
    });

    document.addEventListener('click', function (event) {
      var button = event.target.closest('[data-cart-qty-change]');
      if (!button) return;
      var itemEl = button.closest('[data-cart-item]');
      if (!itemEl) return;
      var line = parseInt(button.getAttribute('data-line'), 10);
      var quantity = 0;
      if (button.getAttribute('data-cart-qty-change') !== 'remove') {
        var input = qs('[data-cart-qty-input]', itemEl);
        var current = parseInt(input ? input.value : '1', 10) || 0;
        quantity = Math.max(0, current + parseInt(button.getAttribute('data-cart-qty-change'), 10));
      }
      itemEl.classList.add('is-loading');
      cartRequest(API.change, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ line: line, quantity: quantity })
      }).then(function () { window.location.reload(); }).catch(function (error) {
        itemEl.classList.remove('is-loading');
        showToast((error && error.message) || cfg.strings.error || 'Something went wrong.', true);
      });
    });

    document.addEventListener('change', function (event) {
      var pageInput = event.target.closest('[data-cart-item] [data-cart-qty-input]');
      if (pageInput) {
        var itemEl = pageInput.closest('[data-cart-item]');
        var quantity = Math.max(0, parseInt(pageInput.value, 10) || 0);
        itemEl.classList.add('is-loading');
        cartRequest(API.change, {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ line: parseInt(pageInput.getAttribute('data-line'), 10), quantity: quantity })
        }).then(function () { window.location.reload(); }).catch(function (error) {
          itemEl.classList.remove('is-loading');
          showToast((error && error.message) || cfg.strings.error || 'Something went wrong.', true);
        });
        return;
      }
      var note = event.target.closest('[data-cart-note]');
      if (note) {
        cartRequest(API.update, {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ note: note.value })
        }).catch(function () {});
      }
    });
  }

  /* ---------- Product page ---------- */
  function initProduct(root) {
    var jsonEl = qs('[data-product-json]', root);
    var form = qs('[data-product-form]', root);
    if (!jsonEl || !form) return;

    var data;
    try { data = JSON.parse(jsonEl.textContent); } catch (error) { return; }
    if (!data || !data.variants || !data.variants.length) return;

    var idInput = qs('[data-variant-id]', form);
    var qtyInput = qs('[data-quantity-input]', form);
    var bundleProp = qs('[data-bundle-property]', form);
    var priceCurrent = qs('[data-price-current]', root);
    var stickyPrice = qs('[data-sticky-price]', root);
    var submitBtn = qs('[data-add-to-cart]', root);
    var submitText = qs('[data-add-to-cart-text]', root);
    var stickyBar = qs('[data-sticky-atc]', root);
    var stickyBtn = qs('[data-sticky-submit]', root);
    var bundleInputs = qsa('[data-bundle-input]', root);
    var optionInputs = qsa('[data-option-input]', root);
    var currentVariant = data.variants.filter(function (v) { return String(v.id) === String(idInput.value); })[0] || data.variants[0];

    /* Gallery */
    var track = qs('[data-gallery-track]', root);
    var slides = qsa('[data-gallery-slide]', root);
    var mediaIndex = 0;

    function goToMedia(index) {
      if (!track || !slides.length) return;
      index = Math.max(0, Math.min(slides.length - 1, index));
      mediaIndex = index;
      track.style.transform = 'translateX(-' + (index * 100) + '%)';
      slides.forEach(function (slide, i) { slide.setAttribute('aria-hidden', i === index ? 'false' : 'true'); });
      qsa('[data-gallery-thumb]', root).forEach(function (thumb) {
        var active = parseInt(thumb.getAttribute('data-gallery-thumb'), 10) === index;
        thumb.classList.toggle('is-active', active);
        if (active) thumb.setAttribute('aria-current', 'true'); else thumb.removeAttribute('aria-current');
      });
      var activeThumb = qs('[data-gallery-thumb="' + index + '"]', root);
      var scroller = activeThumb ? activeThumb.closest('[data-thumb-scroll]') : null;
      if (activeThumb && scroller) {
        var sRect = scroller.getBoundingClientRect();
        var tRect = activeThumb.getBoundingClientRect();
        var delta = (tRect.left + tRect.width / 2) - (sRect.left + sRect.width / 2);
        if (Math.abs(delta) > tRect.width / 2) scroller.scrollBy({ left: delta, behavior: 'smooth' });
      }
    }

    var lightbox = qs('[data-lightbox]', root);
    function openLightbox(index) {
      if (!lightbox) return;
      var slide = slides[index];
      var img = slide ? qs('img', slide) : null;
      if (!img) return;
      var lbImage = qs('[data-lightbox-image]', root);
      var lbCaption = qs('[data-lightbox-caption]', root);
      if (lbImage) { lbImage.src = img.currentSrc || img.src; lbImage.alt = img.alt || ''; }
      if (lbCaption) lbCaption.textContent = img.alt || '';
      openOverlay(lightbox);
    }
    if (lightbox) {
      lightbox.addEventListener('click', function (event) {
        if (event.target.closest('[data-lightbox-close]') || event.target.classList.contains('lightbox__overlay')) closeOverlay(lightbox);
      });
    }

    root.addEventListener('click', function (event) {
      var thumb = event.target.closest('[data-gallery-thumb]');
      if (thumb) { goToMedia(parseInt(thumb.getAttribute('data-gallery-thumb'), 10)); return; }
      if (event.target.closest('[data-gallery-prev]')) { goToMedia((mediaIndex - 1 + slides.length) % slides.length); return; }
      if (event.target.closest('[data-gallery-next]')) { goToMedia((mediaIndex + 1) % slides.length); return; }
      var thumbPrev = event.target.closest('[data-thumb-prev]');
      if (thumbPrev) { var sc1 = qs('[data-thumb-scroll]', root); if (sc1) sc1.scrollBy({ left: -260, behavior: 'smooth' }); return; }
      var thumbNext = event.target.closest('[data-thumb-next]');
      if (thumbNext) { var sc2 = qs('[data-thumb-scroll]', root); if (sc2) sc2.scrollBy({ left: 260, behavior: 'smooth' }); return; }
      var zoom = event.target.closest('[data-gallery-zoom]');
      if (zoom) { openLightbox(mediaIndex); }
    });

    /* Bundles */
    function getBundle() {
      var checked = bundleInputs.filter(function (input) { return input.checked; })[0];
      if (!checked) return { qty: 1, discount: 0, label: 'Buy 1' };
      return {
        qty: parseInt(checked.getAttribute('data-quantity'), 10) || 1,
        discount: parseFloat(checked.getAttribute('data-discount')) || 0,
        label: checked.getAttribute('data-label') || ('Buy ' + checked.value)
      };
    }
    function syncBundle() {
      var selected = getBundle();
      bundleInputs.forEach(function (input) {
        var option = input.closest('.bundle-option');
        if (option) option.classList.toggle('is-selected', input.checked);
      });
      if (qtyInput) qtyInput.value = selected.qty;
      if (bundleProp) bundleProp.value = selected.label;
    }
    function updateBundles() {
      var unit = currentVariant ? currentVariant.price : 0;
      bundleInputs.forEach(function (input) {
        var qty = parseInt(input.getAttribute('data-quantity'), 10) || 1;
        var discount = parseFloat(input.getAttribute('data-discount')) || 0;
        var compare = unit * qty;
        var price = Math.floor((compare * (100 - discount) + 50) / 100);
        var option = input.closest('.bundle-option');
        if (!option) return;
        var priceEl = qs('[data-bundle-price]', option);
        var compareEl = qs('[data-bundle-compare]', option);
        if (priceEl) priceEl.textContent = formatMoney(price);
        if (compareEl) { compareEl.textContent = formatMoney(compare); compareEl.hidden = discount === 0; }
      });
      syncBundle();
    }

    function updateVariant() {
      var options = [];
      qsa('.product-option', root).forEach(function (optionEl) {
        var checked = qs('.product-option__input:checked', optionEl);
        options.push(checked ? checked.value : null);
      });
      var variant = data.variants.filter(function (v) {
        return v.options.every(function (value, index) { return value === options[index]; });
      })[0];
      if (!variant) return;
      currentVariant = variant;
      if (idInput) idInput.value = variant.id;

      qsa('.product-option', root).forEach(function (optionEl) {
        var checked = qs('.product-option__input:checked', optionEl);
        var label = qs('[data-option-selected]', optionEl);
        if (checked && label) label.textContent = checked.value;
      });

      if (priceCurrent) priceCurrent.textContent = formatMoney(variant.price);
      if (stickyPrice) stickyPrice.textContent = formatMoney(variant.price);
      if (submitBtn) submitBtn.disabled = !variant.available;
      if (submitText) submitText.textContent = variant.available ? (cfg.strings.addToCart || 'Add to cart') : (cfg.strings.soldOut || 'Sold out');
      if (stickyBtn) {
        stickyBtn.disabled = !variant.available;
        stickyBtn.textContent = variant.available ? (cfg.strings.addToCart || 'Add to cart') : (cfg.strings.soldOut || 'Sold out');
      }
      updateBundles();

      if (variant.featured_media_id) {
        var featuredSlide = qs('[data-gallery-slide][data-media-id="' + variant.featured_media_id + '"]', root);
        if (featuredSlide) goToMedia(parseInt(featuredSlide.getAttribute('data-media-index'), 10) || 0);
      }
      try {
        var url = new URL(window.location.href);
        url.searchParams.set('variant', variant.id);
        window.history.replaceState({}, '', url.toString());
      } catch (error) { /* ignore */ }
    }

    form.addEventListener('change', function (event) {
      if (event.target.matches('[data-option-input]')) updateVariant();
      if (event.target.matches('[data-bundle-input]')) syncBundle();
    });

    form.addEventListener('submit', function (event) {
      event.preventDefault();
      if (!currentVariant || !currentVariant.available) return;
      if (submitBtn && submitBtn.classList.contains('is-loading')) return;
      var bundle = getBundle();
      var payload = new FormData();
      payload.append('id', currentVariant.id);
      payload.append('quantity', String(bundle.qty));
      payload.append('properties[_bundle]', bundle.label);

      if (submitBtn) { submitBtn.classList.add('is-loading'); submitBtn.disabled = true; }
      cartRequest(API.add, { method: 'POST', body: payload }).then(function () {
        return cfg.cartDrawer ? openCartDrawer() : Promise.resolve();
      }).then(function () {
        if (!cfg.cartDrawer) window.location.href = cfg.routes.cart || '/cart';
      }).catch(function (error) {
        showToast((error && error.message) || cfg.strings.error || 'Something went wrong.', true);
      }).then(function () {
        if (submitBtn) submitBtn.classList.remove('is-loading');
        if (submitBtn) submitBtn.disabled = !(currentVariant && currentVariant.available);
      });
    });

    if (stickyBtn) {
      stickyBtn.addEventListener('click', function () {
        if (typeof form.requestSubmit === 'function') form.requestSubmit();
        else form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      });
    }

    if (submitBtn && stickyBar && 'IntersectionObserver' in window) {
      var stickyObserver = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          var visible = !entry.isIntersecting && entry.boundingClientRect.top < 0;
          stickyBar.classList.toggle('is-visible', visible);
          stickyBar.setAttribute('aria-hidden', visible ? 'false' : 'true');
        });
      }, { threshold: 0 });
      stickyObserver.observe(submitBtn);
    }

    updateBundles();
    if (slides.length > 1) goToMedia(mediaIndex);
  }

  /* ---------- Media carousels (product description section) ---------- */
  function initCarousels() {
    qsa('[data-carousel]').forEach(function (carousel) {
      var track = qs('[data-carousel-track]', carousel);
      if (!track) return;
      var prev = qs('[data-carousel-prev]', carousel);
      var next = qs('[data-carousel-next]', carousel);

      function step() {
        var item = qs('[data-carousel-item]', track);
        if (!item) return track.clientWidth * 0.8;
        var styles = window.getComputedStyle(track);
        var gap = parseFloat(styles.columnGap || styles.gap) || 0;
        return item.getBoundingClientRect().width + gap;
      }
      function update() {
        var max = track.scrollWidth - track.clientWidth - 2;
        if (prev) prev.disabled = track.scrollLeft <= 2;
        if (next) next.disabled = track.scrollLeft >= max;
        var hasOverflow = track.scrollWidth > track.clientWidth + 2;
        if (prev) prev.hidden = !hasOverflow;
        if (next) next.hidden = !hasOverflow;
      }
      if (prev) prev.addEventListener('click', function () { track.scrollBy({ left: -step(), behavior: 'smooth' }); });
      if (next) next.addEventListener('click', function () { track.scrollBy({ left: step(), behavior: 'smooth' }); });
      var timer = null;
      track.addEventListener('scroll', function () {
        window.clearTimeout(timer);
        timer = window.setTimeout(update, 70);
      }, { passive: true });
      window.addEventListener('resize', update);
      update();
      window.setTimeout(update, 400);
    });
  }

  /* ---------- Image slider ---------- */
  function initSliders() {
    qsa('[data-slider]').forEach(function (slider) {
      var track = qs('[data-slider-track]', slider);
      var slides = qsa('[data-slider-slide]', slider);
      if (!track || slides.length < 2) return;
      var dots = qsa('[data-slider-dot]', slider);
      var index = 0;
      var timer = null;
      var interval = parseInt(slider.getAttribute('data-interval'), 10) || 5000;
      var autoplay = slider.getAttribute('data-autoplay') === 'true';

      function go(nextIndex) {
        index = (nextIndex + slides.length) % slides.length;
        track.style.transform = 'translateX(-' + (index * 100) + '%)';
        slides.forEach(function (slide, i) {
          slide.setAttribute('aria-hidden', i === index ? 'false' : 'true');
          slide.classList.toggle('is-active', i === index);
        });
        dots.forEach(function (dot, i) { dot.classList.toggle('is-active', i === index); });
      }
      function stop() { if (timer) { window.clearInterval(timer); timer = null; } }
      function start() {
        stop();
        if (autoplay) timer = window.setInterval(function () { go(index + 1); }, interval);
      }

      var prev = qs('[data-slider-prev]', slider);
      var next = qs('[data-slider-next]', slider);
      if (prev) prev.addEventListener('click', function () { go(index - 1); start(); });
      if (next) next.addEventListener('click', function () { go(index + 1); start(); });
      dots.forEach(function (dot) {
        dot.addEventListener('click', function () { go(parseInt(dot.getAttribute('data-slider-dot'), 10)); start(); });
      });
      slider.addEventListener('mouseenter', stop);
      slider.addEventListener('mouseleave', start);
      slider.addEventListener('focusin', stop);
      slider.addEventListener('focusout', start);

      var startX = 0, startY = 0, tracking = false;
      track.addEventListener('touchstart', function (event) {
        tracking = true; startX = event.touches[0].clientX; startY = event.touches[0].clientY; stop();
      }, { passive: true });
      track.addEventListener('touchend', function (event) {
        if (!tracking) return;
        tracking = false;
        var dx = event.changedTouches[0].clientX - startX;
        var dy = event.changedTouches[0].clientY - startY;
        if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy)) go(index + (dx < 0 ? 1 : -1));
        start();
      }, { passive: true });

      go(0);
      start();
    });
  }

  /* ---------- FAQ accordion: keep one item open at a time ---------- */
  function initAccordions() {
    qsa('[data-accordion]').forEach(function (accordion) {
      var items = qsa('details', accordion);
      items.forEach(function (item) {
        item.addEventListener('toggle', function () {
          if (!item.open) return;
          items.forEach(function (other) { if (other !== item && other.open) other.open = false; });
        });
      });
    });
  }

  /* ---------- Related products (Section Rendering API) ---------- */
  function initRecommendations() {
    qsa('[data-related-products]').forEach(function (container) {
      if (container.children.length > 0) return;
      var url = container.getAttribute('data-url');
      if (!url) return;
      fetch(url, { headers: { 'X-Requested-With': 'XMLHttpRequest' } }).then(function (response) {
        if (!response.ok) throw new Error('Recommendations request failed');
        return response.text();
      }).then(function (text) {
        var doc = new DOMParser().parseFromString(text, 'text/html');
        var next = doc.querySelector('[data-related-products]');
        if (next && next.children.length > 0) container.replaceWith(next);
        else container.remove();
      }).catch(function () { container.remove(); });
    });
  }

  /* ---------- Collection sorting ---------- */
  function initCollection() {
    qsa('[data-sort-select]').forEach(function (select) {
      select.addEventListener('change', function () {
        var form = select.closest('form');
        if (form) form.submit();
      });
    });
  }

  /* ---------- Customer address forms ---------- */
  function fillProvinces(form, defaultValue) {
    var country = qs('[data-address-country]', form);
    var province = qs('[data-address-province]', form);
    if (!country || !province) return;
    var raw = country.selectedOptions && country.selectedOptions[0] ? country.selectedOptions[0].getAttribute('data-provinces') : '[]';
    var provinces = [];
    try { provinces = JSON.parse(raw || '[]'); } catch (error) { provinces = []; }
    province.innerHTML = '';
    if (!provinces.length) {
      province.disabled = true;
      var empty = document.createElement('option');
      empty.value = '';
      empty.textContent = '—';
      province.appendChild(empty);
      return;
    }
    province.disabled = false;
    provinces.forEach(function (item) {
      var name = Array.isArray(item) ? item[0] : item.name;
      var code = Array.isArray(item) ? item[1] : item.code;
      var option = document.createElement('option');
      option.value = name;
      option.textContent = name;
      if (defaultValue && (defaultValue === name || defaultValue === code)) option.selected = true;
      province.appendChild(option);
    });
  }
  function initCustomerAddresses() {
    qsa('[data-address-form]').forEach(function (form) {
      var country = qs('[data-address-country]', form);
      if (!country) return;
      var defaultCountry = country.getAttribute('data-default');
      if (defaultCountry) {
        Array.prototype.forEach.call(country.options, function (option) {
          if (option.value === defaultCountry) option.selected = true;
        });
      }
      var province = qs('[data-address-province]', form);
      var defaultProvince = province ? province.getAttribute('data-default') : '';
      fillProvinces(form, defaultProvince);
      country.addEventListener('change', function () { fillProvinces(form, ''); });
    });
    qsa('[data-address-toggle]').forEach(function (button) {
      button.addEventListener('click', function () {
        var form = document.getElementById(button.getAttribute('data-address-toggle'));
        if (!form) return;
        form.hidden = !form.hidden;
        if (!form.hidden) {
          form.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
          var field = qs('input:not([type="hidden"]):not([type="checkbox"]), select', form);
          if (field && !field.disabled) field.focus({ preventScroll: true });
        }
      });
    });
  }

  /* ---------- Boot ---------- */
  function init() {
    initChrome();
    initCart();
    qsa('[data-product-root]').forEach(initProduct);
    initCarousels();
    initSliders();
    initAccordions();
    initRecommendations();
    initCollection();
    initCustomerAddresses();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
