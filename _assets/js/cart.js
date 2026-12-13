/**
 * Cart Module
 * Local cart state, sidebar order UI, and cart page rendering.
 */
(function() {
    var cmsT = (typeof window !== 'undefined' && window.cmsT) ? window.cmsT : function (k, fb) { return fb; };
    var cmsPlural = (typeof window !== 'undefined' && window.cmsPlural) ? window.cmsPlural : function (n, f, fb) { var p = String(fb || '').split('|'); return n === 1 ? p[0] : (p[1] || p[0]); };
    var app = window.OnlinuumApp = window.OnlinuumApp || {};
    var _billingPeriod = 'monthly';
    var _billingDiscount = 0;

    function getConfig() {
        return app.config || {
            cartStorageKey: 'onlinuum_cart',
            langPct: 0.6,
            countryPct: 0.4
        };
    }

    function normalizeCartItemType(value) {
        var normalized = String(value || '').trim().toLowerCase();
        if (normalized === 'scope') return 'Scope';
        if (normalized === 'solution') return 'Solution';
        if (normalized === 'service' || normalized === 'package') return 'Service';
        return 'Service';
    }

    function isServiceCartItem(itemOrType) {
        var itemType = typeof itemOrType === 'string'
            ? itemOrType
            : (itemOrType && itemOrType.itemType);

        return normalizeCartItemType(itemType) === 'Service';
    }

    var DEFAULT_BILLING = Object.freeze({
        oneTime: true,
        monthly: false,
        yearly: false
    });

    var SERVICE_BILLING_DEFAULTS = Object.freeze({
        oneTime: false,
        monthly: true,
        yearly: false
    });

    function cloneBilling(defaults) {
        return Object.assign({}, defaults || DEFAULT_BILLING);
    }

    function formatMoney(value) {
        return '$' + Math.round(value || 0).toLocaleString('en-US');
    }

    // Root-absolute in-language URL for a site path ('services/' -> '/ru/services/').
    // Resolved against <base href> once here, so the markup carries no relative links.
    function siteUrl(path) {
        return new URL(path, document.baseURI).pathname;
    }

    function escapeHtml(value) {
        return String(value == null ? '' : value)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function parseDiscountValue(value) {
        var num = parseInt(value, 10);
        return isNaN(num) ? null : num;
    }

    function inferItemDiscount(item) {
        var itemPath = String(item && item.page || '').replace(/\/$/, '') || '/';
        var currentPath = window.location.pathname.replace(/\/$/, '') || '/';
        var domDiscountEl;
        var domDiscount;

        if (itemPath && itemPath === currentPath) {
            domDiscountEl = document.querySelector('[data-discount]');
            domDiscount = parseDiscountValue(domDiscountEl && domDiscountEl.dataset ? domDiscountEl.dataset.discount : null);
            if (domDiscount !== null) return domDiscount;
        }

        if (/^\/services\/web-development$/.test(itemPath)) return 0;
        if (/^\/services\/[^/]+$/.test(itemPath)) return 20;
        if (/^\/scopes\/[^/]+$/.test(itemPath)) return 20;
        if (/^\/solutions\/(ai-visibility|seo-ecommerce)$/.test(itemPath)) return 0;

        return null;
    }

    function resolveItemDiscount(item, explicitDiscount) {
        var explicitValue = parseDiscountValue(explicitDiscount);
        var itemValue;
        var inferredValue;
        var globalValue;

        if (explicitValue !== null) return explicitValue;

        // An explicitly persisted numeric discount (including 0) is authoritative.
        // Route inference is only a fallback for legacy items missing the field.
        itemValue = parseDiscountValue(item && item.discount);
        if (itemValue !== null) return itemValue;

        inferredValue = inferItemDiscount(item);
        if (inferredValue !== null) return inferredValue;

        globalValue = parseDiscountValue(_billingDiscount);
        return globalValue !== null ? globalValue : 0;
    }

    function readBillingFromDataset(el, defaults) {
        var billing = cloneBilling(defaults);
        var dataset = el && el.dataset ? el.dataset : {};

        if (dataset.oneTime !== undefined) billing.oneTime = dataset.oneTime === 'true';
        if (dataset.monthly !== undefined) billing.monthly = dataset.monthly === 'true';
        if (dataset.yearly !== undefined) billing.yearly = dataset.yearly === 'true';

        return billing;
    }

    function normalizeCartBilling(item) {
        var billing;

        if (!item) return item;

        item.itemType = normalizeCartItemType(item.itemType);
        billing = item.billing || {};
        billing = {
            oneTime: billing.oneTime !== false,
            monthly: !!billing.monthly,
            yearly: !!billing.yearly
        };

        if (!isServiceCartItem(item)) {
            item.billing = cloneBilling(DEFAULT_BILLING);
            item.payment = 'one-time';
            item.discount = 0;
            return item;
        }

        if (!billing.oneTime && !billing.monthly && !billing.yearly) {
            billing.oneTime = true;
        }

        if (item.payment === 'monthly' && !billing.monthly) {
            item.payment = billing.oneTime ? 'one-time' : (billing.yearly ? 'yearly' : 'one-time');
        } else if (item.payment === 'yearly' && !billing.yearly) {
            item.payment = billing.monthly ? 'monthly' : (billing.oneTime ? 'one-time' : 'one-time');
        } else if (item.payment !== 'one-time' && item.payment !== 'monthly' && item.payment !== 'yearly') {
            item.payment = billing.oneTime ? 'one-time' : (billing.monthly ? 'monthly' : (billing.yearly ? 'yearly' : 'one-time'));
        } else if (item.payment === 'one-time' && !billing.oneTime) {
            item.payment = billing.monthly ? 'monthly' : (billing.yearly ? 'yearly' : 'one-time');
        }

        item.billing = billing;
        return item;
    }

    function updateCartCtaState() {
        var cta = document.getElementById('cartCta');
        var hasItems;
        var isCartPage;
        var isEnabled;

        if (!cta) return;

        hasItems = Object.keys(cart.items).length > 0;
        isCartPage = !!document.getElementById('cartPage');
        isEnabled = hasItems && !isCartPage;

        cta.classList.toggle('btn-disabled', !isEnabled);
        cta.setAttribute('aria-disabled', isEnabled ? 'false' : 'true');
        cta.tabIndex = isEnabled ? 0 : -1;
    }

    function updateCartBadge() {
        var badge = document.getElementById('cartBadge');
        var count;

        if (!badge) return;

        count = Object.keys(cart.items).length;
        badge.textContent = count;
        badge.classList.toggle('hidden', count === 0);
    }

    function getCurrentPageBillingItem() {
        var currentPage = window.location.pathname;

        for (var slug of Object.keys(cart.items)) {
            var item = cart.items[slug];
            if (!item || item.page !== currentPage) continue;
            if (!isServiceCartItem(item)) continue;
            if (item.payment !== 'monthly' && item.payment !== 'yearly') continue;
            return item;
        }

        return null;
    }

    function syncCurrentPageBillingStateFromCart() {
        var item = getCurrentPageBillingItem();

        if (!item) return;

        _billingPeriod = item.payment === 'yearly' ? 'yearly' : 'monthly';
        _billingDiscount = resolveItemDiscount(item);

        document.dispatchEvent(new CustomEvent('billingPeriodChanged', {
            detail: {
                period: _billingPeriod,
                discount: _billingDiscount,
                source: 'cart-init',
                scope: 'page',
                itemPage: item.page || ''
            }
        }));
    }

    var cart = {
        items: {},

        load: function() {
            try {
                var saved = localStorage.getItem(getConfig().cartStorageKey);
                if (saved) {
                    var data = JSON.parse(saved);
                    this.items = data.items || {};

                    for (var slug of Object.keys(this.items)) {
                        var item = this.items[slug];
                        if (!item.payment) {
                            item.payment = item.delivery === 'monthly'
                                ? (item.billingPeriod === 'yearly' ? 'yearly' : 'monthly')
                                : 'one-time';
                            item.discount = item.billingDiscount || item.discount || 0;
                            if (!item.billing) item.billing = cloneBilling(DEFAULT_BILLING);
                            if (!item.itemType) {
                                var pagePath = String(item.page || '');
                                if (/^\/solutions\/[^/]+\/?$/.test(pagePath)) item.itemType = 'Solution';
                                else if (/^\/scopes\/[^/]+\/?$/.test(pagePath)) item.itemType = 'Scope';
                                else item.itemType = 'Service';
                            }
                            delete item.delivery;
                            delete item.billingPeriod;
                            delete item.billingDiscount;
                        }
                        normalizeCartBilling(item);
                        item.discount = resolveItemDiscount(item, item.discount);
                    }
                }
            } catch (e) {
                /* ignore parse errors */
            }
        },

        save: function() {
            try {
                localStorage.setItem(getConfig().cartStorageKey, JSON.stringify({
                    items: this.items
                }));
            } catch (e) {
                /* ignore storage errors */
            }
            updateCartBadge();
            updateCartCtaState();
        },

        add: function(slug, title, tierName, tierLabel, price, custom, payment, billing, itemType, discount) {
            var prev = this.items[slug];

            this.items[slug] = {
                title: title,
                tierName: tierName,
                tierLabel: tierLabel,
                price: price,
                custom: custom,
                payment: payment || 'one-time',
                discount: resolveItemDiscount(prev, discount),
                billing: billing || cloneBilling(DEFAULT_BILLING),
                itemType: normalizeCartItemType(itemType),
                page: window.location.pathname,
                langCount: prev ? prev.langCount || 0 : 0,
                countryCount: prev ? prev.countryCount || 0 : 0
            };

            normalizeCartBilling(this.items[slug]);
            this.save();
            syncCartViews();
        },

        remove: function(slug) {
            delete this.items[slug];

            var cb = document.querySelector('.task-select-cb[data-slug="' + slug + '"]');
            if (cb) {
                cb.checked = false;
                cb.closest('.task-picker-item')?.classList.remove('selected');
            }

            this.save();
            syncCartViews();
        },

        updateTier: function(slug, tierName, tierLabel, price, custom, billing) {
            if (!this.items[slug]) return;

            this.items[slug].tierName = tierName;
            this.items[slug].tierLabel = tierLabel;
            this.items[slug].price = price;
            this.items[slug].custom = custom;
            if (billing) this.items[slug].billing = billing;

            normalizeCartBilling(this.items[slug]);
            this.save();
            syncCartViews();
        },

        _backup: null,

        clear: function() {
            this._backup = JSON.parse(JSON.stringify(this.items));
            this.items = {};
            this.save();
            syncCartViews();

            document.querySelectorAll('.task-select-cb:checked').forEach(function(cb) {
                cb.checked = false;
                cb.closest('.task-picker-item')?.classList.remove('selected');
            });
        },

        clearCurrentPage: function(pagePath) {
            var currentPage = pagePath || window.location.pathname;
            for (var slug of Object.keys(this.items)) {
                if (this.items[slug].page === currentPage) delete this.items[slug];
            }
        },

        restore: function() {
            if (!this._backup) return false;
            this.items = this._backup;
            this._backup = null;
            this.save();
            syncCartViews();
            return true;
        },

        getEffectiveMonthlyPrice: function(item) {
            var monthlyPrice = parseInt(item && item.price, 10) || 0;

            if (isServiceCartItem(item) && item.payment === 'yearly' && item.discount > 0) {
                return Math.round(monthlyPrice * (100 - item.discount) / 100);
            }

            return monthlyPrice;
        },

        getBillingMultiplier: function(item) {
            return isServiceCartItem(item) && item.payment === 'yearly' ? 12 : 1;
        },

        getEffectivePrice: function(item) {
            return this.getEffectiveMonthlyPrice(item) * this.getBillingMultiplier(item);
        },

        getModifierUnitPrice: function(item, pct, useListPrice) {
            var baseMonthly = useListPrice
                ? (parseInt(item && item.price, 10) || 0)
                : this.getEffectiveMonthlyPrice(item);

            return Math.round(baseMonthly * pct) * this.getBillingMultiplier(item);
        },

        getEquivalentMonthlyTotal: function(item) {
            var config = getConfig();
            var base = this.getEffectiveMonthlyPrice(item);
            var langExtra = Math.round(base * config.langPct) * (item.langCount || 0);
            var countryExtra = Math.round(base * config.countryPct) * (item.countryCount || 0);
            return base + langExtra + countryExtra;
        },

        getAnnualSavings: function(item) {
            var config = getConfig();
            var monthlyBase;
            var listMonthlyTotal;

            if (!isServiceCartItem(item) || item.payment !== 'yearly' || item.discount <= 0) {
                return 0;
            }

            monthlyBase = parseInt(item && item.price, 10) || 0;
            listMonthlyTotal = monthlyBase
                + (Math.round(monthlyBase * config.langPct) * (item.langCount || 0))
                + (Math.round(monthlyBase * config.countryPct) * (item.countryCount || 0));

            return (listMonthlyTotal * 12) - this.getItemTotal(item);
        },

        getItemPricingMeta: function(item) {
            var itemType = normalizeCartItemType(item.itemType);
            var baseAmount = this.getEffectivePrice(item);
            var totalAmount = this.getItemTotal(item);
            var detailLines = [];
            var suffix = '';

            if (item.custom) {
                return {
                    baseLabel: cmsT('cart_custom', 'Custom'),
                    totalLabel: cmsT('cart_custom', 'Custom'),
                    detailLines: detailLines
                };
            }

            if (isServiceCartItem(item)) {
                if (item.payment === 'monthly') {
                    suffix = cmsT('cart_per_mo', '/mo');
                    detailLines.push(cmsT('cart_monthly_subscription', 'Monthly subscription'));
                } else if (item.payment === 'yearly') {
                    suffix = cmsT('cart_per_year', '/year');
                    detailLines.push(cmsT('cart_billed_upfront', 'Billed upfront') + ' · ' + formatMoney(this.getEquivalentMonthlyTotal(item)) + cmsT('cart_mo_equivalent', '/mo equivalent'));
                    if (this.getAnnualSavings(item) > 0) {
                        detailLines.push(cmsT('cart_save', 'Save') + ' ' + formatMoney(this.getAnnualSavings(item)) + cmsT('cart_per_year', '/year'));
                    }
                } else {
                    detailLines.push(cmsT('cart_one_time_service', 'One-time service engagement'));
                }
            } else if (itemType === 'Solution') {
                detailLines.push(cmsT('cart_one_time_solution', 'One-time solution audit'));
            } else if (itemType === 'Scope') {
                detailLines.push(cmsT('cart_one_time_scope', 'One-time scope deliverable'));
            } else {
                detailLines.push(cmsT('cart_one_time_deliverable', 'One-time deliverable'));
            }

            return {
                baseLabel: formatMoney(baseAmount) + suffix,
                totalLabel: formatMoney(totalAmount) + suffix,
                detailLines: detailLines
            };
        },

        getSelectionSummary: function(items) {
            var summary = {
                dueToday: 0,
                monthlyRecurring: 0,
                yearlyEquivalentMonthly: 0,
                yearlySavings: 0,
                hasCustom: false
            };
            var list = Array.isArray(items) ? items : Object.values(items || {});

            list.forEach(function(item) {
                if (!item) return;

                normalizeCartBilling(item);
                if (item.custom) summary.hasCustom = true;

                if (isServiceCartItem(item) && item.payment === 'monthly') {
                    summary.monthlyRecurring += cart.getItemTotal(item);
                }

                summary.dueToday += cart.getItemTotal(item);

                if (isServiceCartItem(item) && item.payment === 'yearly') {
                    summary.yearlyEquivalentMonthly += cart.getEquivalentMonthlyTotal(item);
                    summary.yearlySavings += cart.getAnnualSavings(item);
                }
            });

            return summary;
        },

        getItemTotal: function(item) {
            var config = getConfig();
            var base = this.getEffectivePrice(item);
            var langExtra = this.getModifierUnitPrice(item, config.langPct) * (item.langCount || 0);
            var countryExtra = this.getModifierUnitPrice(item, config.countryPct) * (item.countryCount || 0);
            return base + langExtra + countryExtra;
        },

        getTotal: function() {
            var summary = this.getSelectionSummary(this.items);
            return {
                total: summary.dueToday,
                hasCustom: summary.hasCustom,
                summary: summary
            };
        },

        buildOrderEmail: function(comment) {
            var config = getConfig();
            var keys = Object.keys(this.items);
            var lines = ['ORDER DETAILS', ''];
            var num = 1;

            for (var slug of keys) {
                var item = this.items[slug];
                var lc = item.langCount || 0;
                var cc = item.countryCount || 0;
                var paymentLabel = item.payment === 'yearly'
                    ? 'Yearly prepay'
                    : (item.payment === 'monthly' ? 'Monthly subscription' : 'One-time');
                var effectivePrice = this.getEffectivePrice(item);
                var itemTotal = this.getItemTotal(item);
                var periodSuffix = item.payment === 'monthly' ? '/mo' : (item.payment === 'yearly' ? '/year' : '');
                var perLang = this.getModifierUnitPrice(item, config.langPct);
                var perCountry = this.getModifierUnitPrice(item, config.countryPct);

                lines.push(num + '. ' + item.title + (item.tierName ? ' (' + item.tierName + (item.tierLabel ? ' — ' + item.tierLabel : '') + ')' : ''));
                lines.push('   Type: ' + normalizeCartItemType(item.itemType));
                lines.push('   Payment: ' + paymentLabel);
                if (item.payment === 'yearly') {
                    lines.push('   Equivalent monthly: ' + formatMoney(this.getEquivalentMonthlyTotal(item)) + '/mo');
                    if (this.getAnnualSavings(item) > 0) {
                        lines.push('   Savings: ' + formatMoney(this.getAnnualSavings(item)) + '/year');
                    }
                }
                if (lc > 0) lines.push('   Additional Languages: +' + lc + ' × ' + formatMoney(perLang) + periodSuffix + ' = ' + formatMoney(lc * perLang));
                if (cc > 0) lines.push('   Additional Countries: +' + cc + ' × ' + formatMoney(perCountry) + periodSuffix + ' = ' + formatMoney(cc * perCountry));
                lines.push('   Base: ' + (effectivePrice > 0 ? formatMoney(effectivePrice) + periodSuffix : 'Custom quote'));
                lines.push('   Subtotal: ' + (effectivePrice > 0 ? formatMoney(itemTotal) + periodSuffix : 'Custom quote'));
                lines.push('');
                num++;
            }

            var totals = this.getTotal();
            if (totals.summary.dueToday > 0) {
                lines.push('DUE TODAY: ' + (totals.hasCustom ? 'From ' : '') + formatMoney(totals.summary.dueToday));
            }
            if (totals.summary.monthlyRecurring > 0) {
                lines.push('MONTHLY RECURRING: ' + (totals.hasCustom ? 'From ' : '') + formatMoney(totals.summary.monthlyRecurring) + '/mo');
            }
            if (totals.summary.yearlyEquivalentMonthly > 0) {
                lines.push('YEARLY EQUIVALENT: ' + formatMoney(totals.summary.yearlyEquivalentMonthly) + '/mo');
            }
            if (totals.summary.yearlySavings > 0) {
                lines.push('ANNUAL SAVINGS: ' + formatMoney(totals.summary.yearlySavings) + '/year');
            }
            if (comment) {
                lines.push('');
                lines.push('COMMENT:');
                lines.push(comment);
            }

            return lines.join('\n');
        },

        renderSidebar: function() {
            var container = document.getElementById('cartItems');
            var modifiers = document.getElementById('cartModifiers');
            var totalsEl = document.getElementById('cartTotals');
            var scope;
            var scopedItems = {};
            var keys;
            var html;
            var subtotal;
            var hasCustom;
            var grandTotal;
            var modifierTotal;
            var subtotalEl;
            var feesEl;
            var totalEl;
            var subtotalLabelEl;
            var feesLabelEl;
            var totalLabelEl;
            var summaryMetaEl;
            var emptyMessage;

            if (!container) return;

            scope = container.dataset.cartScope || 'all';
            emptyMessage = container.dataset.emptyMsg || cmsT('cart_empty', 'Your cart is empty.');

            for (var slug of Object.keys(this.items)) {
                if (scope === 'current' && this.items[slug].page !== window.location.pathname) continue;
                scopedItems[slug] = this.items[slug];
            }
            keys = Object.keys(scopedItems);

            if (keys.length === 0) {
                container.innerHTML = '<p class="cart-empty-msg">' + escapeHtml(emptyMessage) + '</p>';
                if (modifiers) modifiers.classList.add('hidden');
                if (totalsEl) totalsEl.classList.add('hidden');
                return;
            }

            if (modifiers) modifiers.classList.add('hidden');
            if (totalsEl) totalsEl.classList.remove('hidden');

            html = '';
            subtotal = 0;
            hasCustom = false;

            for (var itemSlug of keys) {
                var item = scopedItems[itemSlug];
                var effectivePrice;
                var pricingMeta;
                var tierLine;
                var perLang;
                var perCountry;
                var paymentControl;

                if (item.custom) hasCustom = true;
                normalizeCartBilling(item);
                effectivePrice = cart.getEffectivePrice(item);
                pricingMeta = cart.getItemPricingMeta(item);
                subtotal += effectivePrice;
                perLang = cart.getModifierUnitPrice(item, getConfig().langPct);
                perCountry = cart.getModifierUnitPrice(item, getConfig().countryPct);
                paymentControl = buildCartPaymentControl(item, itemSlug);
                tierLine = item.tierName
                    ? escapeHtml(item.tierName) + (item.tierLabel ? ' — ' + escapeHtml(item.tierLabel) : '') + ' — ' + pricingMeta.baseLabel
                    : pricingMeta.baseLabel;

                html += '<div class="cart-line-item">' +
                    '<div class="cart-item-info">' +
                        '<a class="cart-item-title cart-item-link" href="' + escapeHtml(item.page || '#') + '">' + escapeHtml(item.title) + '</a>' +
                        '<span class="cart-item-tier">' + tierLine + '</span>' +
                        pricingMeta.detailLines.map(function(line) {
                            return '<span class="cart-billing-note">' + line + '</span>';
                        }).join('') +
                        '<div class="cart-line-controls">' +
                            '<div class="cart-line-row cart-line-row-payment">' +
                                '<span class="cart-line-label">' + cmsT('cart_payment', 'Payment') + '</span>' +
                                '<div class="cart-line-row-actions">' + paymentControl + '</div>' +
                            '</div>' +
                            buildSidebarModifierControl(item, itemSlug, 'langCount', cmsT('cart_additional_languages', 'Additional Languages'), perLang) +
                            buildSidebarModifierControl(item, itemSlug, 'countryCount', cmsT('cart_additional_countries', 'Additional Countries'), perCountry) +
                        '</div>' +
                    '</div>' +
                    '<div class="cart-item-actions">' +
                        '<span class="cart-item-price">' + pricingMeta.totalLabel + '</span>' +
                        '<button class="cart-item-remove" data-slug="' + escapeHtml(itemSlug) + '" title="' + cmsT('cart_remove', 'Remove') + '">&times;</button>' +
                    '</div>' +
                '</div>';
            }
            container.innerHTML = html;

            container.querySelectorAll('.cart-item-remove').forEach(function(btn) {
                btn.addEventListener('click', function() {
                    cart.remove(btn.dataset.slug);
                });
            });
            container.querySelectorAll('.cart-payment-opt').forEach(function(btn) {
                btn.addEventListener('click', function() {
                    updateSidebarItemPayment(btn.dataset.slug, btn.dataset.val);
                });
            });
            container.querySelectorAll('.cart-inline-btn').forEach(function(btn) {
                btn.addEventListener('click', function() {
                    updateSidebarItemModifier(btn.dataset.slug, btn.dataset.field, btn.dataset.action);
                });
            });

            grandTotal = 0;
            for (var totalSlug of keys) {
                grandTotal += cart.getItemTotal(scopedItems[totalSlug]);
            }
            modifierTotal = grandTotal - subtotal;

            subtotalEl = document.getElementById('cartSubtotal');
            feesEl = document.getElementById('cartFees');
            totalEl = document.getElementById('cartTotal');
            subtotalLabelEl = document.getElementById('cartSubtotalLabel');
            feesLabelEl = document.getElementById('cartFeesLabel');
            totalLabelEl = document.getElementById('cartTotalLabel');
            summaryMetaEl = document.getElementById('cartSummaryMeta');

            var pageSummary = cart.getSelectionSummary(scopedItems);
            var summaryLines = [];
            var isMonthlyOnly = pageSummary.monthlyRecurring > 0 && pageSummary.monthlyRecurring === pageSummary.dueToday;

            if (subtotalEl) subtotalEl.textContent = (hasCustom ? cmsT('price_from', 'From') + ' ' : '') + formatMoney(subtotal);
            if (feesEl) feesEl.textContent = modifierTotal > 0 ? '+' + formatMoney(modifierTotal) : '$0';
            if (subtotalLabelEl) subtotalLabelEl.textContent = isMonthlyOnly ? cmsT('cart_base_per_mo', 'Base / mo') : (pageSummary.yearlyEquivalentMonthly > 0 && pageSummary.monthlyRecurring === 0 ? cmsT('cart_base_per_year', 'Base / year') : cmsT('cart_base', 'Base'));
            if (feesLabelEl) feesLabelEl.textContent = isMonthlyOnly ? cmsT('cart_modifiers_per_mo', 'Modifiers / mo') : (pageSummary.yearlyEquivalentMonthly > 0 && pageSummary.monthlyRecurring === 0 ? cmsT('cart_modifiers_per_year', 'Modifiers / year') : cmsT('cart_modifiers', 'Modifiers'));
            if (totalEl) {
                if (isMonthlyOnly) {
                    totalEl.textContent = (hasCustom ? cmsT('price_from', 'From') + ' ' : '') + formatMoney(pageSummary.monthlyRecurring) + cmsT('cart_per_mo', '/mo');
                } else {
                    totalEl.textContent = (hasCustom ? cmsT('price_from', 'From') + ' ' : '') + formatMoney(pageSummary.dueToday);
                }
            }
            if (totalLabelEl) {
                totalLabelEl.textContent = isMonthlyOnly ? cmsT('cart_monthly_total', 'Monthly Total') : cmsT('cart_estimated_total', 'Estimated Total');
            }
            if (pageSummary.monthlyRecurring > 0 && !isMonthlyOnly) {
                summaryLines.push('<div class="cart-summary-line"><span>' + cmsT('cart_monthly_recurring', 'Monthly recurring') + '</span><strong>' + formatMoney(pageSummary.monthlyRecurring) + cmsT('cart_per_mo', '/mo') + '</strong></div>');
            }
            if (pageSummary.yearlyEquivalentMonthly > 0) {
                summaryLines.push('<div class="cart-summary-line"><span>' + cmsT('cart_equivalent_monthly', 'Equivalent monthly') + '</span><strong>' + formatMoney(pageSummary.yearlyEquivalentMonthly) + cmsT('cart_per_mo', '/mo') + '</strong></div>');
            }
            if (pageSummary.yearlySavings > 0) {
                summaryLines.push('<div class="cart-summary-line"><span>' + cmsT('cart_you_save', 'You save') + '</span><strong>' + formatMoney(pageSummary.yearlySavings) + cmsT('cart_per_year', '/year') + '</strong></div>');
            }
            if (summaryMetaEl) {
                summaryMetaEl.innerHTML = summaryLines.join('');
                summaryMetaEl.classList.toggle('hidden', summaryLines.length === 0);
            }
        }
    };

    function syncCurrentPageTaskPickerState() {
        var currentPage = window.location.pathname;

        document.querySelectorAll('.task-picker-item').forEach(function(itemEl) {
            var cb = itemEl.querySelector('.task-select-cb');
            var slug;
            var cartItem;
            var isSelected;
            var tierButtons;
            var matchedTier = null;

            if (!cb) return;

            slug = cb.dataset.slug || itemEl.dataset.taskSlug;
            cartItem = slug ? cart.items[slug] : null;
            isSelected = !!(cartItem && cartItem.page === currentPage);
            tierButtons = itemEl.querySelectorAll('.tier-btn');

            cb.checked = isSelected;
            itemEl.classList.toggle('selected', isSelected);
            itemEl.classList.toggle('expanded', isSelected || itemEl.classList.contains('expanded'));

            tierButtons.forEach(function(btn) {
                btn.classList.remove('active');
                btn.setAttribute('aria-pressed', 'false');

                if (!isSelected || !cartItem) return;
                if (btn.dataset.tierName === cartItem.tierName && (btn.dataset.tierLabel || '') === (cartItem.tierLabel || '')) {
                    matchedTier = btn;
                }
            });

            if (isSelected) {
                matchedTier = matchedTier || tierButtons[0];
                if (matchedTier) {
                    matchedTier.classList.add('active');
                    matchedTier.setAttribute('aria-pressed', 'true');
                }
            }
        });
        document.dispatchEvent(new CustomEvent('taskPickerSynced'));
    }

    function syncCartViews() {
        syncCurrentPageTaskPickerState();
        cart.renderSidebar();
        if (typeof app.renderCartPage === 'function') {
            app.renderCartPage();
        }
    }

    function buildCartPaymentControl(item, slug) {
        var billing = item.billing || cloneBilling(DEFAULT_BILLING);
        var safeSlug = escapeHtml(slug);
        var html = '';

        if (!isServiceCartItem(item)) {
            return '<span class="cart-payment-label">' + cmsT('cart_one_time', 'One-time') + '</span>';
        }

        if (billing.oneTime && !billing.monthly && !billing.yearly) {
            return '<span class="cart-payment-label">' + cmsT('cart_one_time', 'One-time') + '</span>';
        }

        html += '<div class="cart-payment-tabs">';
        if (billing.monthly) {
            html += '<button class="cart-payment-opt' + (item.payment === 'monthly' ? ' active' : '') + '" data-slug="' + safeSlug + '" data-val="monthly">' + cmsT('cart_monthly', 'Monthly') + '</button>';
        }
        if (billing.yearly) {
            html += '<button class="cart-payment-opt' + (item.payment === 'yearly' ? ' active' : '') + '" data-slug="' + safeSlug + '" data-val="yearly">' + cmsT('cart_yearly', 'Yearly') + '</button>';
        }
        html += '</div>';
        return html;
    }

    function buildSidebarModifierControl(item, slug, field, label, unitPrice) {
        var value = item[field] || 0;
        var fee = unitPrice * value;
        var safeSlug = escapeHtml(slug);

        return '<div class="cart-line-row cart-line-row-modifier">' +
            '<span class="cart-line-label">' + label + '</span>' +
            '<div class="cart-line-row-actions">' +
                '<div class="cart-inline-counter">' +
                    '<button class="cart-inline-btn" data-slug="' + safeSlug + '" data-field="' + field + '" data-action="minus">−</button>' +
                    '<span class="cart-inline-val">' + value + '</span>' +
                    '<button class="cart-inline-btn" data-slug="' + safeSlug + '" data-field="' + field + '" data-action="plus">+</button>' +
                '</div>' +
            '</div>' +
            '<span class="cart-line-row-value">' + (value > 0 ? '+' + formatMoney(fee) : '$0') + '</span>' +
        '</div>';
    }

    function updateSidebarItemPayment(slug, val) {
        var item = cart.items[slug];

        if (!item || item.payment === val) return;
        if (!isServiceCartItem(item)) return;
        if (val !== 'monthly' && val !== 'yearly') return;

        document.dispatchEvent(new CustomEvent('billingPeriodChanged', {
            detail: { period: val, discount: resolveItemDiscount(item), source: 'order-sidebar', scope: 'single', itemSlug: slug, itemPage: item.page || '' }
        }));
    }

    function updateSidebarItemModifier(slug, field, action) {
        var item = cart.items[slug];
        var value;

        if (!item) return;

        value = item[field] || 0;
        if (action === 'plus') value++;
        else value = Math.max(0, value - 1);
        item[field] = value;
        cart.save();
        syncCartViews();
    }

    function initBillingState() {
        var el = document.querySelector('[data-discount]');
        if (el) _billingDiscount = parseInt(el.dataset.discount) || 0;
    }

    function revealOrderTabForSelection() {
        if (typeof app.openOrderSidebar === 'function') {
            app.openOrderSidebar({ openSidebar: false, scroll: false });
            return;
        }
    }

    function bindTaskPickerEvents() {
        document.addEventListener('taskToggled', function(e) {
            var d = e.detail;
            var billing = d.billing || cloneBilling(DEFAULT_BILLING);
            var payment = billing.monthly ? _billingPeriod : 'one-time';

            if (d.selected) {
                cart.add(d.slug, d.title, d.tierName, d.tierLabel, d.price, d.custom, payment, billing, 'Scope');
                revealOrderTabForSelection();
            } else {
                cart.remove(d.slug);
            }
        });

        document.addEventListener('tierChanged', function(e) {
            var d = e.detail;
            cart.updateTier(d.taskSlug, d.tierName, d.tierLabel, d.price, d.custom, d.billing);
            revealOrderTabForSelection();
        });

        document.addEventListener('billingPeriodChanged', function(e) {
            var currentPage = window.location.pathname;
            var detail = e && e.detail ? e.detail : {};
            var targetSlug = detail.itemSlug || '';
            var scope = detail.scope || 'page';

            _billingPeriod = detail.period;
            if (parseDiscountValue(detail.discount) !== null) {
                _billingDiscount = parseDiscountValue(detail.discount);
            }

            for (var slug of Object.keys(cart.items)) {
                var item = cart.items[slug];
                if (scope === 'single') {
                    if (slug !== targetSlug) continue;
                } else if (item.page !== currentPage) {
                    continue;
                }
                if (!isServiceCartItem(item)) {
                    normalizeCartBilling(item);
                    continue;
                }
                item.discount = resolveItemDiscount(item, detail.discount);
                if (item.payment !== 'one-time') {
                    item.payment = _billingPeriod;
                }
                normalizeCartBilling(item);
            }

            cart.save();
            syncCartViews();
        });
    }

    function initSidebarCart() {
        var currentPage;
        var hasPageItems = false;

        if (!document.getElementById('cartItems')) return;

        cart.renderSidebar();
        syncCurrentPageTaskPickerState();

        currentPage = window.location.pathname;
        for (var slug of Object.keys(cart.items)) {
            if (cart.items[slug].page === currentPage) {
                hasPageItems = true;
                break;
            }
        }

        if (hasPageItems) return;

        document.querySelectorAll('.task-select-cb:checked').forEach(function(cb) {
            var item = cb.closest('.task-picker-item');
            var activeTier = item?.querySelector('.tier-btn.active');
            var billing = readBillingFromDataset(cb, DEFAULT_BILLING);
            var payment = billing.monthly ? _billingPeriod : 'one-time';

            cart.add(
                cb.dataset.slug,
                cb.dataset.title,
                activeTier ? activeTier.dataset.tierName : 'S',
                activeTier ? activeTier.dataset.tierLabel : '',
                activeTier ? (parseInt(activeTier.dataset.price) || 0) : 0,
                activeTier ? activeTier.dataset.custom === 'true' : false,
                payment,
                billing,
                'Scope'
            );
        });
    }

    function initPricingCartIntegration() {
        if (!document.getElementById('cartItems')) return;

        document.querySelectorAll('.pricing-package .btn').forEach(function(btn) {
            btn.addEventListener('click', function(e) {
                var pkg = btn.closest('.pricing-package');
                var grid = pkg.closest('.pricing-packages-grid');
                var nameEl = pkg.querySelector('.package-header h3');
                var priceEl = pkg.querySelector('.price-current');
                var pkgName;
                var serviceName;
                var slug;
                var price;
                var billing;
                var payment;
                var monthlyPrice;
                var discount;

                if (!nameEl || !priceEl) return;

                e.preventDefault();
                pkgName = nameEl.textContent.trim();
                serviceName = (grid && grid.dataset.service) ? grid.dataset.service : '';
                slug = (serviceName ? serviceName.toLowerCase().replace(/[^a-z0-9]+/g, '-') + '-' : '') + pkgName.toLowerCase().replace(/[^a-z0-9]+/g, '-');
                price = parseInt(priceEl.textContent.replace(/[^0-9]/g, '')) || 0;

                document.querySelectorAll('.pricing-package').forEach(function(option) {
                    option.classList.remove('pricing-package-selected');
                });
                pkg.classList.add('pricing-package-selected');

                billing = readBillingFromDataset(pkg, SERVICE_BILLING_DEFAULTS);
                payment = billing.monthly ? _billingPeriod : 'one-time';
                monthlyPrice = parseInt(priceEl.dataset.monthly) || price;
                discount = grid ? (parseDiscountValue(grid.dataset.discount) || 0) : 0;

                cart.clearCurrentPage();
                cart.add(slug, serviceName || pkgName, pkgName, '', monthlyPrice, false, payment, billing, 'Service', discount);
                revealOrderTabForSelection();
            });
        });

        document.querySelectorAll('.pricing-simple-cta').forEach(function(btn) {
            btn.addEventListener('click', function(e) {
                var section = btn.closest('.pricing-block');
                var titleEl = section ? section.querySelector('h2') : null;
                var priceEl = section ? section.querySelector('.price-current') : null;
                var title;
                var slug;
                var price;
                var card;
                var billing;
                var payment;
                var itemType;
                var discountSource;
                var discount;

                if (!titleEl || !priceEl) return;

                e.preventDefault();
                title = titleEl.textContent.trim();
                slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-');
                price = parseInt(priceEl.dataset.monthly) || parseInt(priceEl.textContent.replace(/[^0-9]/g, '')) || 0;
                card = btn.closest('.pricing-simple-card');
                itemType = /^\/solutions\/[^/]+\/?$/.test(window.location.pathname) ? 'Solution' : 'Service';
                billing = itemType === 'Service' ? readBillingFromDataset(card, SERVICE_BILLING_DEFAULTS) : cloneBilling(DEFAULT_BILLING);
                payment = itemType === 'Service' && billing.monthly ? _billingPeriod : 'one-time';
                discountSource = section ? section.querySelector('[data-discount]') : null;
                discount = discountSource ? (parseDiscountValue(discountSource.dataset.discount) || 0) : 0;

                cart.clearCurrentPage();
                cart.add(slug, title, '', '', price, false, payment, billing, itemType, discount);
                revealOrderTabForSelection();

                if (window.innerWidth < 2200) {
                    app.openActionPanel?.('order');
                }
            });
        });

        document.querySelectorAll('.pricing-tier').forEach(function(tier) {
            tier.style.cursor = 'pointer';
            tier.addEventListener('click', function() {
                var nameEl = tier.querySelector('.tier-name');
                var priceEl = tier.querySelector('.tier-price');
                var tierName;
                var section;
                var headerEl;
                var serviceName;
                var slug;
                var price;
                var ctaCard;
                var billing;
                var payment;
                var discountSource;
                var discount;

                if (!nameEl || !priceEl) return;

                tierName = nameEl.textContent.trim();
                section = tier.closest('.pricing-block');
                headerEl = section ? section.querySelector('.pricing-header h2') : null;
                serviceName = headerEl ? headerEl.textContent.trim() : '';
                slug = (serviceName ? serviceName.toLowerCase().replace(/[^a-z0-9]+/g, '-') + '-' : '') + tierName.toLowerCase().replace(/[^a-z0-9]+/g, '-');
                price = parseInt(priceEl.textContent.replace(/[^0-9]/g, '')) || 0;

                document.querySelectorAll('.pricing-tier').forEach(function(option) {
                    option.classList.remove('active');
                });
                tier.classList.add('active');

                ctaCard = section ? section.querySelector('.pricing-cta-card') : null;
                billing = readBillingFromDataset(ctaCard, SERVICE_BILLING_DEFAULTS);
                payment = billing.monthly ? _billingPeriod : 'one-time';
                discountSource = section ? section.querySelector('[data-discount]') : null;
                discount = discountSource ? (parseDiscountValue(discountSource.dataset.discount) || 0) : 0;

                cart.clearCurrentPage();
                cart.add(slug, serviceName || tierName, tierName, '', price, false, payment, billing, 'Service', discount);
                revealOrderTabForSelection();
            });
        });
    }

    function initCartCta() {
        var cartCta = document.getElementById('cartCta');

        updateCartCtaState();
        if (!cartCta) return;

        cartCta.addEventListener('click', function(e) {
            var isDisabled = cartCta.classList.contains('btn-disabled') || cartCta.getAttribute('aria-disabled') === 'true';

            if (!isDisabled) return;
            e.preventDefault();
            if (!document.getElementById('cartPage')) {
                var note = cartCta.parentElement && cartCta.parentElement.querySelector('.widget-note');
                if (note) {
                    note.textContent = cmsT('cart_select_services_alert', 'Please select services to build your order.');
                    note.setAttribute('role', 'status');
                }
            }
        });
    }

    function initCartPage() {
        var cartPage = document.getElementById('cartPage');

        if (!cartPage) return;

        function readCartFormState() {
            return {
                comment: document.getElementById('cartComment')?.value || '',
                name: document.getElementById('cartName')?.value || '',
                phone: document.getElementById('cartPhone')?.value || '',
                email: document.getElementById('cartEmail')?.value || '',
                source: document.getElementById('cartSource')?.value || '',
                legalAck: !!document.getElementById('cartLegalAck')?.checked
            };
        }

        function restoreCartFormState(formState) {
            if (formState.comment) document.getElementById('cartComment').value = formState.comment;
            if (formState.name) document.getElementById('cartName').value = formState.name;
            if (formState.phone) document.getElementById('cartPhone').value = formState.phone;
            if (formState.email) document.getElementById('cartEmail').value = formState.email;
            if (formState.source) document.getElementById('cartSource').value = formState.source;
            if (formState.legalAck) {
                var legalAck = document.getElementById('cartLegalAck');
                if (legalAck) legalAck.checked = true;
            }
            if (typeof app.initSourceSelectDropdowns === 'function') {
                app.initSourceSelectDropdowns();
            }
        }

        function renderEmptyCartPage() {
            cartPage.innerHTML = '<div class="cart-page-empty">' +
                '<p>' + cmsT('cart_page_empty', 'Your cart is empty') + '</p>' +
                '<div class="cart-actions" style="justify-content:center;">' +
                    '<a href="' + siteUrl('services/') + '" class="btn btn-primary">' + cmsT('cart_browse_services', 'Browse Services') + '</a>' +
                    (cart._backup ? '<button class="btn btn-secondary" id="cartRestore">' + cmsT('cart_restore_cart', 'Restore Cart') + '</button>' : '') +
                '</div>' +
            '</div>';

            document.getElementById('cartRestore')?.addEventListener('click', function() {
                cart.restore();
            });
        }

        function buildCartTable(keys) {
            var html = '<div class="cart-table-wrap"><table class="cart-table"><thead><tr>' +
                '<th>' + cmsT('cart_item', 'Item') + '</th>' +
                '<th>' + cmsT('cart_type', 'Type') + '</th>' +
                '<th>' + cmsT('cart_payment', 'Payment') + '</th>' +
                '<th>' + cmsT('cart_additional_languages', 'Additional Languages') + '</th>' +
                '<th>' + cmsT('cart_additional_countries', 'Additional Countries') + '</th>' +
                '<th class="text-right">' + cmsT('cart_total', 'Total') + '</th>' +
                '<th></th>' +
            '</tr></thead><tbody>';
            var grandTotal = 0;
            var hasCustom = false;
            var config = getConfig();

            for (var slug of keys) {
                var item = cart.items[slug];
                var safeSlug = escapeHtml(slug);
                var lc;
                var cc;
                var effectivePrice;
                var itemTotal;
                var perLang;
                var perCountry;
                var itemType;
                var basePriceStr;
                var tierStr;
                var billing;
                var pricingMeta;
                var paymentCell = '<span class="cart-cell-main">' + cmsT('cart_one_time', 'One-time') + '</span>';

                normalizeCartBilling(item);
                if (item.custom) hasCustom = true;

                lc = item.langCount || 0;
                cc = item.countryCount || 0;
                effectivePrice = cart.getEffectivePrice(item);
                itemTotal = cart.getItemTotal(item);
                perLang = cart.getModifierUnitPrice(item, config.langPct);
                perCountry = cart.getModifierUnitPrice(item, config.countryPct);
                itemType = normalizeCartItemType(item.itemType);
                pricingMeta = cart.getItemPricingMeta(item);

                grandTotal += itemTotal;

                basePriceStr = pricingMeta.baseLabel;
                tierStr = item.tierName ? escapeHtml(item.tierName) + (item.tierLabel ? ' — ' + escapeHtml(item.tierLabel) : '') + ' — ' : '';

                billing = item.billing || cloneBilling(DEFAULT_BILLING);
                paymentCell = buildCartPaymentControl(item, slug);

                html += '<tr>' +
                    '<td>' +
                        '<a class="cart-item-name cart-item-link" href="' + escapeHtml(item.page || '#') + '">' + escapeHtml(item.title) + '</a>' +
                        '<span class="cart-item-tier">' + tierStr + basePriceStr + '</span>' +
                        pricingMeta.detailLines.map(function(line) {
                            return '<span class="cart-billing-note">' + line + '</span>';
                        }).join('') +
                    '</td>' +
                    '<td class="cart-col-type"><span class="cart-cell-main">' + cmsT('cart_type_' + itemType.toLowerCase(), itemType) + '</span></td>' +
                    '<td class="cart-col-payment">' + paymentCell + '</td>' +
                    '<td>' +
                        '<div class="cart-inline-counter">' +
                            '<button class="cart-inline-btn" data-slug="' + safeSlug + '" data-field="langCount" data-action="minus">−</button>' +
                            '<span class="cart-inline-val">' + lc + '</span>' +
                            '<button class="cart-inline-btn" data-slug="' + safeSlug + '" data-field="langCount" data-action="plus">+</button>' +
                        '</div>' +
                        (lc > 0 ? '<span class="cart-inline-fee">+' + formatMoney(perLang * lc) + '</span>' : '') +
                    '</td>' +
                    '<td>' +
                        '<div class="cart-inline-counter">' +
                            '<button class="cart-inline-btn" data-slug="' + safeSlug + '" data-field="countryCount" data-action="minus">−</button>' +
                            '<span class="cart-inline-val">' + cc + '</span>' +
                            '<button class="cart-inline-btn" data-slug="' + safeSlug + '" data-field="countryCount" data-action="plus">+</button>' +
                        '</div>' +
                        (cc > 0 ? '<span class="cart-inline-fee">+' + formatMoney(perCountry * cc) + '</span>' : '') +
                    '</td>' +
                    '<td class="text-right"><span class="cart-item-price">' + pricingMeta.totalLabel + '</span></td>' +
                    '<td><button class="cart-item-remove-btn" data-slug="' + safeSlug + '">&times;</button></td>' +
                '</tr>';
            }

            html += '</tbody></table></div>';
            return {
                html: html,
                grandTotal: grandTotal,
                hasCustom: hasCustom,
                summary: cart.getSelectionSummary(keys.map(function(itemSlug) {
                    return cart.items[itemSlug];
                }))
            };
        }

        function cartField(id, type, label, placeholder, required, autocomplete) {
            return '<div class="cart-field">' +
                '<label class="cart-field-label" for="' + id + '">' + label + (required ? ' <span aria-hidden="true">*</span>' : '') + '</label>' +
                '<input type="' + type + '" class="cart-field-input" id="' + id + '"' +
                    (placeholder ? ' placeholder="' + placeholder + '"' : '') +
                    (autocomplete ? ' autocomplete="' + autocomplete + '"' : '') +
                    (required ? ' required aria-required="true"' : '') +
                    ' aria-describedby="' + id + 'Error" />' +
                '<p class="cart-field-error" id="' + id + 'Error" aria-live="polite"></p>' +
            '</div>';
        }

        function buildCartRequestForm() {
            return '<div class="cart-comment-section">' +
                '<label class="cart-field-label" for="cartComment">' + cmsT('cart_order_notes', 'Order Notes') + '</label>' +
                '<textarea class="cart-field-input" id="cartComment" placeholder="' + cmsT('cart_notes_placeholder', 'Add notes or special requests...') + '" rows="3"></textarea>' +
            '</div>' +
            '<div class="cart-request-section">' +
                '<div class="cart-request-fields">' +
                    cartField('cartName', 'text', cmsT('form_label_name', 'Name'), '', false, 'name') +
                    cartField('cartEmail', 'email', cmsT('form_label_email', 'Work email'), '', true, 'email') +
                '</div>' +
                '<div class="cart-request-fields">' +
                    cartField('cartWebsite', 'url', cmsT('form_label_website', 'Website'), 'https://', false, 'url') +
                    cartField('cartPhone', 'tel', cmsT('form_label_phone', 'Phone'), '', false, 'tel') +
                '</div>' +
                '<div class="cart-request-fields cart-request-fields-single">' +
                    '<div class="cart-field">' +
                        '<label class="cart-field-label" for="cartSource">' + cmsT('form_source_label', 'How did you hear about us?') + '</label>' +
                        '<select class="cart-field-input" id="cartSource">' +
                            '<option value="" disabled selected>' + cmsT('form_source_choose', 'Choose one') + '</option>' +
                            '<option value="search">' + cmsT('form_source_search', 'Search engine') + '</option>' +
                            '<option value="social">' + cmsT('form_source_social', 'Social media') + '</option>' +
                            '<option value="referral">' + cmsT('form_source_referral', 'Referral') + '</option>' +
                            '<option value="ad">' + cmsT('form_source_ad', 'Advertisement') + '</option>' +
                            '<option value="ai">' + cmsT('form_source_ai', 'Artificial Intelligence') + '</option>' +
                            '<option value="friends">' + cmsT('form_source_friends', 'Friends / Colleagues') + '</option>' +
                            '<option value="newsletter">' + cmsT('form_source_newsletter', 'Email Newsletter') + '</option>' +
                            '<option value="other">' + cmsT('form_source_other', 'Other') + '</option>' +
                        '</select>' +
                    '</div>' +
                '</div>' +
                '<label class="widget-checkbox legal-checkbox cart-legal-checkbox">' +
                    '<input type="checkbox" id="cartLegalAck" aria-describedby="cartLegalAckError" data-error="' + cmsT('cart_legal_error', 'Please confirm the Terms and Privacy Policy before sending your request.') + '" />' +
                    '<span class="legal-consent-copy">' + cmsT('cart_legal_agree', 'I have read and agree to the') + ' <a href="' + siteUrl('terms/') + '" class="legal-consent-link">' + cmsT('cart_terms_of_service', 'Terms of Service') + '</a> ' + cmsT('cart_and', 'and') + ' <a href="' + siteUrl('privacy/') + '" class="legal-consent-link">' + cmsT('cart_privacy_policy', 'Privacy Policy') + '</a>.</span>' +
                '</label>' +
                '<p class="cart-field-error" id="cartLegalAckError" aria-live="polite"></p>' +
                '<div class="cart-actions">' +
                    '<button type="button" class="btn btn-primary" id="cartSendRequest">' + cmsT('cart_request_quote', 'Request Quote') + '</button>' +
                '</div>' +
                '<button type="button" class="cart-clear-link" id="cartPageClear">' + cmsT('cart_clear_cart', 'Clear Cart') + '</button>' +
            '</div>';
        }

        function setFieldError(id, message) {
            var input = document.getElementById(id);
            var err = document.getElementById(id + 'Error');
            if (err) err.textContent = message || '';
            if (input) {
                if (message) input.setAttribute('aria-invalid', 'true');
                else input.removeAttribute('aria-invalid');
            }
        }

        // Two-step clear: the first click arms it, the second empties the cart
        function bindClearCart(btn) {
            var timer = null;
            var idle = btn.textContent;
            btn.addEventListener('click', function() {
                if (btn.dataset.armed === 'true') {
                    clearTimeout(timer);
                    cart.clear();
                    return;
                }
                btn.dataset.armed = 'true';
                btn.textContent = cmsT('cart_clear_confirm', 'Click again to empty the cart');
                timer = setTimeout(function() {
                    btn.dataset.armed = 'false';
                    btn.textContent = idle;
                }, 4000);
            });
        }

        function renderCartSuccess() {
            // The request is sent, so the cart has done its job; clear first because
            // clearing re-renders the cart page
            cart.clear();
            cartPage.innerHTML = '<div class="cart-page-success">' +
                '<h3>' + cmsT('cart_request_sent', 'Request Sent!') + '</h3>' +
                '<p>' + cmsT('cart_success_message', 'We\'ll review your order and get back to you within 24 hours.') + '</p>' +
                '<div class="cart-actions">' +
                    '<a href="' + siteUrl('services/') + '" class="btn btn-primary">' + cmsT('cart_continue_shopping', 'Continue Shopping') + '</a>' +
                '</div>' +
            '</div>';
        }

        function submitCartOrder(keys, grandTotal) {
            var email = document.getElementById('cartEmail')?.value.trim();
            var name = document.getElementById('cartName')?.value.trim() || 'Website Visitor';
            var phone = document.getElementById('cartPhone')?.value.trim() || '';
            var comment = document.getElementById('cartComment')?.value.trim();
            var source = document.getElementById('cartSource')?.value || '';
            var website = document.getElementById('cartWebsite')?.value.trim() || '';
            var legalAck = document.getElementById('cartLegalAck');
            var btn = document.getElementById('cartSendRequest');

            var emailOk = !!email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
            setFieldError('cartEmail', emailOk ? '' : cmsT('form_email_invalid', 'Please enter a valid email address.'));
            setFieldError('cartLegalAck', (legalAck && legalAck.checked) ? '' :
                ((legalAck && legalAck.dataset.error) || cmsT('form_legal_required', 'Please confirm the required legal notice.')));
            if (!emailOk) {
                document.getElementById('cartEmail')?.focus();
                return;
            }
            if (!legalAck || !legalAck.checked) {
                legalAck?.focus();
                return;
            }

            app.submitWeb3Form?.({
                subject: 'Order Request — ' + keys.length + ' items — Onlinuum',
                from_name: name,
                replyto: email,
                name: name,
                email: email,
                phone: phone,
                website: website,
                message: (website ? 'Website: ' + website + '\n\n' : '') + cart.buildOrderEmail(comment),
                source: source,
                legal_ack: 'yes'
            }, btn, function() {
                app.pushDL?.('generate_lead', {
                    cart_items: keys.length,
                    cart_total: grandTotal
                });
                renderCartSuccess();
            });
        }

        function bindCartPageEvents(keys, grandTotal) {
            cartPage.querySelectorAll('.cart-item-remove-btn').forEach(function(btn) {
                btn.addEventListener('click', function() {
                    cart.remove(btn.dataset.slug);
                });
            });

            cartPage.querySelectorAll('.cart-payment-opt').forEach(function(btn) {
                btn.addEventListener('click', function() {
                    var slug = btn.dataset.slug;
                    var val = btn.dataset.val;
                    var item = cart.items[slug];

                    if (!item || item.payment === val) return;
                    if (!isServiceCartItem(item)) return;
                    if (val !== 'monthly' && val !== 'yearly') return;

                    document.dispatchEvent(new CustomEvent('billingPeriodChanged', {
                        detail: { period: val, discount: resolveItemDiscount(item), source: 'cart-page', scope: 'single', itemSlug: slug, itemPage: item.page || '' }
                    }));
                });
            });

            cartPage.querySelectorAll('.cart-inline-btn').forEach(function(btn) {
                btn.addEventListener('click', function() {
                    var slug = btn.dataset.slug;
                    var field = btn.dataset.field;
                    var action = btn.dataset.action;
                    var item = cart.items[slug];
                    var val;

                    if (!item) return;

                    val = item[field] || 0;
                    if (action === 'plus') val++;
                    else val = Math.max(0, val - 1);
                    item[field] = val;
                    cart.save();
                    syncCartViews();
                });
            });

            var clearBtn = document.getElementById('cartPageClear');
            if (clearBtn) bindClearCart(clearBtn);

            document.getElementById('cartSendRequest')?.addEventListener('click', function() {
                submitCartOrder(keys, grandTotal);
            });
        }

        function renderCartPage() {
            var formState = readCartFormState();
            var keys = Object.keys(cart.items);
            var table;
            var html;
            var primaryTotalLabel;
            var primaryTotalValue;
            var summaryLines = [];

            if (keys.length === 0) {
                renderEmptyCartPage();
                return;
            }

            table = buildCartTable(keys);
            html = table.html;
            var isMonthlyOnly = table.summary.monthlyRecurring > 0 && table.summary.monthlyRecurring === table.summary.dueToday;
            if (table.summary.monthlyRecurring > 0 && !isMonthlyOnly) {
                summaryLines.push('<div class="cart-summary-line"><span>' + cmsT('cart_monthly_recurring', 'Monthly recurring') + '</span><strong>' + formatMoney(table.summary.monthlyRecurring) + cmsT('cart_per_mo', '/mo') + '</strong></div>');
            }
            if (table.summary.yearlyEquivalentMonthly > 0) {
                summaryLines.push('<div class="cart-summary-line"><span>' + cmsT('cart_equivalent_monthly', 'Equivalent monthly') + '</span><strong>' + formatMoney(table.summary.yearlyEquivalentMonthly) + cmsT('cart_per_mo', '/mo') + '</strong></div>');
            }
            if (table.summary.yearlySavings > 0) {
                summaryLines.push('<div class="cart-summary-line"><span>' + cmsT('cart_you_save', 'You save') + '</span><strong>' + formatMoney(table.summary.yearlySavings) + cmsT('cart_per_year', '/year') + '</strong></div>');
            }
            primaryTotalLabel = isMonthlyOnly ? cmsT('cart_monthly_total', 'Monthly Total') : cmsT('cart_estimated_total', 'Estimated Total');
            primaryTotalValue = isMonthlyOnly
                ? formatMoney(table.summary.monthlyRecurring) + cmsT('cart_per_mo', '/mo')
                : formatMoney(table.summary.dueToday);
            html += '<div class="cart-totals">' +
                '<div class="cart-totals-group">' +
                    (summaryLines.length ? '<div class="cart-page-summary cart-summary-items">' + summaryLines.join('') + '</div>' : '') +
                    '<div class="cart-total-panel">' +
                        '<div class="cart-total-amount">' + (table.hasCustom ? cmsT('price_from', 'From') + ' ' : '') + primaryTotalValue + '</div>' +
                        '<div class="cart-total-label">' + primaryTotalLabel + '</div>' +
                        '<p class="cart-total-note">' + cmsT('cart_estimate_note', 'The final price is confirmed in your quote. Nothing is charged now.') + '</p>' +
                    '</div>' +
                '</div>' +
            '</div>';
            html += buildCartRequestForm();

            cartPage.innerHTML = html;
            restoreCartFormState(formState);
            bindCartPageEvents(keys, table.grandTotal);
        }

        app.renderCartPage = renderCartPage;
        renderCartPage();
    }

    function bindCrossTabSync() {
        // Keep this tab in sync when another tab mutates the cart in localStorage.
        // Without this, a stale re-render here could clobber the other tab's changes.
        window.addEventListener('storage', function(e) {
            if (e.key !== null && e.key !== getConfig().cartStorageKey) return;
            cart.load();
            syncCartViews();
            updateCartBadge();
        });
    }

    function initCart() {
        if (app.cartInitialized) return;
        app.cartInitialized = true;

        cart.load();
        initBillingState();
        bindTaskPickerEvents();
        syncCurrentPageBillingStateFromCart();
        initSidebarCart();
        initPricingCartIntegration();
        initCartCta();
        updateCartBadge();
        initCartPage();
        bindCrossTabSync();
    }

    app.defaultBilling = DEFAULT_BILLING;
    app.serviceBillingDefaults = SERVICE_BILLING_DEFAULTS;
    app.readBillingFromDataset = readBillingFromDataset;
    app.normalizeCartItemType = normalizeCartItemType;
    app.isServiceCartItem = isServiceCartItem;
    app.cart = cart;
    app.initCart = initCart;
    window.cart = cart;
})();
