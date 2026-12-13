/**
 * Forms Module
 * Contact flows, CTA routing, and enhanced selects.
 */
(function() {
    var app = window.OnlinuumApp = window.OnlinuumApp || {};
    var cmsT = (typeof window !== 'undefined' && window.cmsT) ? window.cmsT : function (k, fb) { return fb; };
    var cmsPlural = (typeof window !== 'undefined' && window.cmsPlural) ? window.cmsPlural : function (n, f, fb) { var p = String(fb || '').split('|'); return n === 1 ? p[0] : (p[1] || p[0]); };

    function initSidebarTabs() {
        document.querySelectorAll('.sidebar-tabs').forEach(function(tabs) {
            tabs.querySelectorAll('.sidebar-tab').forEach(function(tab) {
                tab.addEventListener('click', function() {
                    var target = tab.dataset.tab;

                    tabs.querySelectorAll('.sidebar-tab').forEach(function(currentTab) {
                        currentTab.classList.toggle('active', currentTab.dataset.tab === target);
                    });

                    var sidebar = tabs.closest('.sidebar-content');
                    if (!sidebar) return;

                    sidebar.querySelectorAll('.sidebar-tab-content').forEach(function(panel) {
                        panel.classList.toggle('hidden', panel.dataset.tabContent !== target);
                    });
                });
            });
        });
    }

    function getBtnLabel(el) {
        return (el.textContent || '').replace(/\s+/g, ' ').trim();
    }

    function isContactHref(href) {
        if (!href) return false;
        var normalized = href.replace(/^\.\//, '').replace(/^\/+/, '').toLowerCase();
        return normalized === 'contact' || normalized.startsWith('contact/') || normalized.startsWith('contact?');
    }

    // Label of the CTA that opened the contact panel (e.g. "Enquire About Essential"),
    // sent with the sidebar contact form as `cta_clicked` next to page_url.
    function rememberContactCta(el) {
        app.contactCta = el ? getBtnLabel(el).slice(0, 120) : '';
    }

    function isSidebarContactHref(href) {
        return (href || '').trim().toLowerCase() === '#sidebar-contact';
    }

    function findLocalOrderSection() {
        var root = document.querySelector('main') || document;
        return (
            root.querySelector('.pricing-block') ||
            root.querySelector('#task-picker') ||
            root.querySelector('.task-picker-block')
        );
    }

    function scrollToLocalOrderSection() {
        var section = findLocalOrderSection();
        if (!section) return false;
        section.scrollIntoView({ behavior: 'smooth', block: 'start' });
        return true;
    }

    function openContactSidebar() {
        var contactWidget = null;
        var contactPanel;

        app.openActionPanel?.('contact');

        contactPanel = document.querySelector('.sidebar-action-panel[data-action-panel="contact"]:not(.hidden)');
        if (!contactPanel) return;

        contactWidget = contactPanel.querySelector('.widget');

        if (!contactWidget) {
            contactPanel.querySelectorAll('.widget').forEach(function(widget) {
                if (contactWidget) return;
                var title = widget.querySelector('.widget-title');
                if (title && title.textContent.trim().toLowerCase() === 'contact us') {
                    contactWidget = widget;
                }
            });
        }

        contactWidget?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }

    function addFromPricingBlock() {
        var simpleBtn = document.querySelector('.pricing-simple-cta');
        if (simpleBtn) {
            simpleBtn.click();
            return true;
        }

        var packageBtn = document.querySelector('.pricing-package .btn');
        if (packageBtn) {
            packageBtn.click();
            return true;
        }

        var tier = document.querySelector('.pricing-tier');
        if (tier) {
            tier.click();
            return true;
        }

        return false;
    }

    function addFromTaskPicker() {
        var firstChecked = document.querySelector('.task-select-cb:checked');
        var cb = firstChecked || document.querySelector('.task-select-cb');
        var billing = null;
        var item = null;
        var activeTier = null;

        if (!cb) return false;

        item = cb.closest('.task-picker-item');
        activeTier = item ? item.querySelector('.tier-btn.active') : null;
        billing = app.readBillingFromDataset
            ? app.readBillingFromDataset(cb, app.defaultBilling)
            : { oneTime: true, monthly: false, yearly: false };

        if (!cb.checked) {
            cb.checked = true;
            cb.dispatchEvent(new Event('change', { bubbles: true }));
            return true;
        }

        document.dispatchEvent(new CustomEvent('taskToggled', {
            detail: {
                slug: cb.dataset.slug,
                title: cb.dataset.title,
                selected: true,
                tierName: activeTier ? activeTier.dataset.tierName : 'S',
                tierLabel: activeTier ? activeTier.dataset.tierLabel : '',
                price: activeTier ? (parseInt(activeTier.dataset.price) || 0) : 0,
                custom: activeTier ? activeTier.dataset.custom === 'true' : false,
                billing: billing
            }
        }));

        return true;
    }

    function openOrderSidebar(options) {
        var opts = options || {};
        var shouldScroll = opts.scroll !== false;
        var shouldOpenSidebar = opts.openSidebar !== false;

        if (shouldOpenSidebar) app.openActionPanel?.('order');
        else {
            app.sidebarAction?.setAttribute('data-panel', 'order');
            app.syncSidebarOverlay?.();
        }

        if (shouldScroll) {
            document.getElementById('cartItems')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }
    }

    function normalizeCtaButtons() {
        document.querySelectorAll('a.btn, button.btn').forEach(function(btn) {
            var label;
            var href;

            if (btn.id === 'cartSendRequest' || btn.id === 'cartCta' || btn.closest('#cartPage')) return;
            if (btn.closest('.pricing-block') && document.getElementById('cartItems')) return;

            label = getBtnLabel(btn);
            href = btn.tagName === 'A' ? (btn.getAttribute('href') || '').trim() : '';

            if (/^(request quote|get quote)$/i.test(label)) {
                btn.dataset.ctaAction = 'open-contact';
                if (btn.tagName === 'A') btn.setAttribute('href', '#sidebar-contact');
                return;
            }

            if (/^(discuss your project|ask us|apply|request consultation|contact us)$/i.test(label)) {
                btn.dataset.ctaAction = 'open-contact';
                if (btn.tagName === 'A') btn.setAttribute('href', '#sidebar-contact');
                return;
            }

            if (/^book consultation$/i.test(label)) {
                if (btn.tagName === 'A' && isSidebarContactHref(href)) {
                    btn.dataset.ctaAction = 'open-contact';
                } else {
                    btn.dataset.ctaAction = 'booking-disabled';
                    btn.classList.add('btn-disabled');
                    btn.setAttribute('aria-disabled', 'true');
                    if (btn.tagName === 'A') btn.setAttribute('href', '#');
                }
                return;
            }

            if (/^order audit$/i.test(label)) {
                btn.dataset.ctaAction = 'scroll-order';
                if (btn.tagName === 'A') btn.setAttribute('href', '#pricing');
                return;
            }

            if (btn.tagName === 'A' && (isContactHref(href) || isSidebarContactHref(href))) {
                btn.dataset.ctaAction = 'open-contact';
                btn.setAttribute('href', '#sidebar-contact');
            }
        });
    }

    function setupGlobalCtaActions() {
        var path = window.location.pathname.replace(/\/+$/, '');
        var hasOrderCart = !!document.getElementById('cartItems');
        var isScopeDetail = /^\/scopes\/[^/]+$/.test(path);
        var isServiceDetail = /^\/services\/[^/]+$/.test(path);
        var isSolutionDetail = /^\/solutions\/[^/]+$/.test(path);

        document.addEventListener('click', function(e) {
            var link = e.target.closest('a[href]');
            var btn;
            var label;
            var href;
            var inPricingBlock;
            var ctaAction;

            if (link) {
                href = (link.getAttribute('href') || '').trim();
                if (hasOrderCart && link.closest('.pricing-block')) {
                    // Pricing buttons on order-cart pages should add to order, not jump to contact tab.
                } else if (href === '#pricing' || href === '#task-picker') {
                    e.preventDefault();
                    if (!scrollToLocalOrderSection()) openOrderSidebar();
                    return;
                } else if (isContactHref(href) || isSidebarContactHref(href)) {
                    e.preventDefault();
                    rememberContactCta(link);
                    openContactSidebar();
                    return;
                }
            }

            btn = e.target.closest('a.btn, button.btn');
            if (!btn) return;
            if (btn.id === 'cartSendRequest' || btn.id === 'cartCta') return;

            label = getBtnLabel(btn);
            href = btn.tagName === 'A' ? (btn.getAttribute('href') || '').trim() : '';
            inPricingBlock = !!btn.closest('.pricing-block');
            ctaAction = btn.dataset.ctaAction || '';

            if (ctaAction === 'booking-disabled') {
                e.preventDefault();
                alert(cmsT('form_booking_unavailable', 'Booking is not available yet.'));
                return;
            }

            if (ctaAction === 'open-contact') {
                e.preventDefault();
                rememberContactCta(btn);
                openContactSidebar();
                return;
            }

            if (ctaAction === 'scroll-order') {
                e.preventDefault();
                if (!scrollToLocalOrderSection()) openOrderSidebar();
                return;
            }

            if (!inPricingBlock && isServiceDetail && /^start with\b/i.test(label)) {
                e.preventDefault();
                if (addFromPricingBlock()) openOrderSidebar();
                else openContactSidebar();
                return;
            }

            if (!inPricingBlock && isSolutionDetail && (/^request audit$/i.test(label) || (/^get\b/i.test(label) && /\baudit\b/i.test(label)))) {
                e.preventDefault();
                if (addFromPricingBlock()) openOrderSidebar();
                else openContactSidebar();
                return;
            }

            if (!inPricingBlock && isScopeDetail && (href === '#task-picker' || /^start with\b/i.test(label) || (/^get\b/i.test(label) && /\baudit\b/i.test(label)))) {
                e.preventDefault();
                if (addFromTaskPicker()) openOrderSidebar();
                else openContactSidebar();
            }
        });
    }

    function initSidebarShare() {
        var shareWidget = document.getElementById('sidebarShare');
        var contactPanel = document.querySelector('.sidebar-action-panel[data-action-panel="contact"]');
        var canonicalHref;
        var pageUrl;
        var pageTitle;
        var encodedUrl;
        var encodedTitle;

        if (!shareWidget) return;

        if (contactPanel) {
            contactPanel.appendChild(shareWidget);
        } else {
            var lastContactWidget = null;

            document.querySelectorAll('.sidebar-content .widget').forEach(function(widget) {
                var hasEmail = !!widget.querySelector('input[type="email"], input[name="email"]');
                var hasMessage = !!widget.querySelector('textarea[name="message"], textarea.form-input');
                var hasSubmit = !!widget.querySelector('button.btn-primary.btn-full');

                if (hasEmail && hasMessage && hasSubmit) {
                    lastContactWidget = widget;
                }
            });

            if (lastContactWidget) {
                lastContactWidget.insertAdjacentElement('afterend', shareWidget);
            }
        }

        canonicalHref = document.querySelector('link[rel="canonical"]')?.getAttribute('href') || '';
        pageUrl = canonicalHref.trim() || window.location.href;
        pageTitle = document.title || 'ONLINUUM';
        encodedUrl = encodeURIComponent(pageUrl);
        encodedTitle = encodeURIComponent(pageTitle);

        shareWidget.querySelectorAll('.sidebar-share-btn[data-share]').forEach(function(btn) {
            var network = (btn.dataset.share || '').toLowerCase();

            if (network === 'linkedin' && btn.tagName === 'A') {
                btn.href = 'https://www.linkedin.com/sharing/share-offsite/?url=' + encodedUrl;
            } else if (network === 'x' && btn.tagName === 'A') {
                btn.href = 'https://twitter.com/intent/tweet?url=' + encodedUrl + '&text=' + encodedTitle;
            } else if (network === 'facebook' && btn.tagName === 'A') {
                btn.href = 'https://www.facebook.com/sharer/sharer.php?u=' + encodedUrl;
            } else if (network === 'copy') {
                var originalTitle = btn.getAttribute('title') || cmsT('ui_copy_link', 'Copy Link');
                var originalAria = btn.getAttribute('aria-label') || cmsT('ui_copy_link', 'Copy Link');

                btn.addEventListener('click', function() {
                    var markCopied = function() {
                        btn.classList.add('copied');
                        btn.setAttribute('title', cmsT('ui_copied', 'Copied'));
                        btn.setAttribute('aria-label', cmsT('ui_copied', 'Copied'));
                        setTimeout(function() {
                            btn.classList.remove('copied');
                            btn.setAttribute('title', originalTitle);
                            btn.setAttribute('aria-label', originalAria);
                        }, 1200);
                    };

                    if (navigator.clipboard && navigator.clipboard.writeText) {
                        navigator.clipboard.writeText(pageUrl).then(markCopied).catch(function() {
                            window.prompt(cmsT('ui_copy_link_prompt', 'Copy this link:'), pageUrl);
                        });
                    } else {
                        window.prompt(cmsT('ui_copy_link_prompt', 'Copy this link:'), pageUrl);
                    }
                });
            }
        });
    }

    function initSourceSelectDropdowns() {
        var selects = document.querySelectorAll(
            '.sidebar-content .widget select.form-input[name="source"], #cartSource.cart-field-input'
        );
        var viewportPadding = 16;
        var menuDefaultMaxHeight = 220;
        var menuMinHeight = 120;
        var menuMaxHeight = 360;

        if (!selects.length) return;

        function closeAllSourceSelects(except) {
            document.querySelectorAll('.source-select.open').forEach(function(wrapper) {
                if (except && wrapper === except) return;

                wrapper.classList.remove('open', 'open-up');
                wrapper.querySelector('.source-select-toggle')?.setAttribute('aria-expanded', 'false');

                var menu = wrapper.querySelector('.source-select-menu');
                if (menu) menu.style.maxHeight = '';
            });
        }

        function positionSourceMenu(wrapper, menu) {
            var rect = wrapper.getBoundingClientRect();
            var spaceBelow = window.innerHeight - rect.bottom - viewportPadding;
            var spaceAbove = rect.top - viewportPadding;
            var openUp = spaceBelow < menuDefaultMaxHeight && spaceAbove > spaceBelow;
            var availableSpace = openUp ? spaceAbove : spaceBelow;
            var nextMaxHeight = Math.max(menuMinHeight, Math.min(menuMaxHeight, Math.floor(availableSpace)));

            wrapper.classList.toggle('open-up', openUp);
            menu.style.maxHeight = nextMaxHeight + 'px';
        }

        function repositionOpenSourceMenus() {
            document.querySelectorAll('.source-select.open').forEach(function(wrapper) {
                var menu = wrapper.querySelector('.source-select-menu');
                if (menu) positionSourceMenu(wrapper, menu);
            });
        }

        selects.forEach(function(select) {
            var group;
            var wrapper;
            var toggle;
            var label;
            var arrow;
            var arrowPath;
            var menu;

            if (select.dataset.enhanced === 'true') return;
            select.dataset.enhanced = 'true';

            group = select.closest('.form-group') || select.parentElement;
            if (!group) return;

            wrapper = document.createElement('div');
            wrapper.className = 'source-select';
            if (select.id === 'cartSource') {
                wrapper.classList.add('source-select-cart');
            }

            toggle = document.createElement('button');
            toggle.type = 'button';
            toggle.className = 'source-select-toggle';
            toggle.setAttribute('aria-haspopup', 'listbox');
            toggle.setAttribute('aria-expanded', 'false');

            // Derive accessible name from associated label element
            var associatedLabel = group.querySelector('label');
            if (associatedLabel) {
                toggle.setAttribute('aria-labelledby', associatedLabel.id || (function() {
                    var id = 'src-label-' + Math.random().toString(36).slice(2, 8);
                    associatedLabel.id = id;
                    return id;
                }()));
            } else if (select.getAttribute('aria-label')) {
                toggle.setAttribute('aria-label', select.getAttribute('aria-label'));
            }

            label = document.createElement('span');
            label.className = 'source-select-label';
            toggle.appendChild(label);

            var arrowTemplate = document.querySelector('#svg-chevron-down svg');
            if (arrowTemplate) {
                arrow = arrowTemplate.cloneNode(true);
                arrow.setAttribute('class', 'dropdown-arrow');
            } else {
                arrow = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
                arrow.setAttribute('class', 'dropdown-arrow');
                arrow.setAttribute('viewBox', '0 0 24 24');
                arrow.setAttribute('fill', 'none');
                arrow.setAttribute('stroke', 'currentColor');
                arrow.setAttribute('stroke-width', '2');
                arrowPath = document.createElementNS('http://www.w3.org/2000/svg', 'polyline');
                arrowPath.setAttribute('points', '6 9 12 15 18 9');
                arrow.appendChild(arrowPath);
            }
            toggle.appendChild(arrow);

            menu = document.createElement('div');
            menu.className = 'source-select-menu';
            menu.setAttribute('role', 'listbox');

            var menuId = 'src-menu-' + Math.random().toString(36).slice(2, 8);
            menu.id = menuId;
            toggle.setAttribute('aria-controls', menuId);

            function updateState() {
                var selected = select.options[select.selectedIndex] || select.options[0];
                var fallback = select.options[0];
                var hasValue = !!(selected && selected.value);

                label.textContent = hasValue
                    ? selected.textContent
                    : (fallback ? fallback.textContent : cmsT('form_select_placeholder', 'Select'));
                toggle.classList.toggle('is-placeholder', !hasValue);

                menu.querySelectorAll('.source-select-option').forEach(function(optionBtn) {
                    var value = optionBtn.dataset.value || '';
                    var isActive = value === select.value && value !== '';
                    optionBtn.classList.toggle('active', isActive);
                    optionBtn.setAttribute('aria-selected', isActive ? 'true' : 'false');
                });
            }

            Array.from(select.options).forEach(function(option) {
                var optionBtn = document.createElement('button');

                optionBtn.type = 'button';
                optionBtn.className = 'source-select-option dropdown-option';
                optionBtn.setAttribute('role', 'option');
                optionBtn.setAttribute('aria-selected', 'false');
                optionBtn.textContent = option.textContent;
                optionBtn.dataset.value = option.value;

                if (option.disabled) {
                    optionBtn.disabled = true;
                    optionBtn.classList.add('disabled');
                }

                optionBtn.addEventListener('click', function() {
                    if (optionBtn.disabled) return;

                    select.value = optionBtn.dataset.value || '';
                    select.dispatchEvent(new Event('change', { bubbles: true }));
                    wrapper.classList.remove('open', 'open-up');
                    toggle.setAttribute('aria-expanded', 'false');
                    menu.style.maxHeight = '';
                });

                menu.appendChild(optionBtn);
            });

            toggle.addEventListener('click', function(e) {
                var willOpen;

                e.stopPropagation();
                willOpen = !wrapper.classList.contains('open');
                closeAllSourceSelects(wrapper);
                wrapper.classList.toggle('open', willOpen);

                if (willOpen) {
                    positionSourceMenu(wrapper, menu);
                } else {
                    wrapper.classList.remove('open-up');
                    menu.style.maxHeight = '';
                }

                toggle.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
            });

            // Arrow-key navigation within the open menu
            menu.addEventListener('keydown', function(e) {
                var options = Array.from(menu.querySelectorAll('.source-select-option:not(:disabled)'));
                var focused = document.activeElement;
                var idx = options.indexOf(focused);

                if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    var next = options[idx + 1] || options[0];
                    if (next) next.focus();
                } else if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    var prev = options[idx - 1] || options[options.length - 1];
                    if (prev) prev.focus();
                } else if (e.key === 'Home') {
                    e.preventDefault();
                    if (options[0]) options[0].focus();
                } else if (e.key === 'End') {
                    e.preventDefault();
                    if (options[options.length - 1]) options[options.length - 1].focus();
                }
            });

            select.addEventListener('change', updateState);
            group.appendChild(wrapper);
            wrapper.appendChild(toggle);
            wrapper.appendChild(menu);
            select.classList.add('source-select-native');
            select.setAttribute('tabindex', '-1');
            wrapper.appendChild(select);
            updateState();
        });

        if (!document.body.dataset.sourceSelectInit) {
            document.addEventListener('click', function(e) {
                if (!e.target.closest('.source-select')) closeAllSourceSelects();
            });
            document.addEventListener('keydown', function(e) {
                if (e.key === 'Escape') closeAllSourceSelects();
            });
            window.addEventListener('resize', repositionOpenSourceMenus);
            window.addEventListener('scroll', repositionOpenSourceMenus, true);
            document.body.dataset.sourceSelectInit = 'true';
        }
    }

    function submitWeb3Form(payload, submitBtn, onSuccess) {
        var originalText;
        var queryParams;
        var consent;
        var analyticsConsentState;

        if (!submitBtn) return Promise.resolve(false);

        originalText = submitBtn.textContent;
        submitBtn.textContent = cmsT('form_sending', 'Sending...');
        submitBtn.disabled = true;
        queryParams = new URLSearchParams(window.OnlinuumLanding ? new URL(window.OnlinuumLanding.url).search : window.location.search);
        consent = window.OnlinuumConsent;
        analyticsConsentState = consent && consent.hasChoice
            ? (consent.hasChoice() ? (consent.has('analytics') ? 'granted' : 'denied') : 'unset')
            : 'unavailable';

        return fetch('https://api.web3forms.com/submit', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(Object.assign({
                access_key: app.config ? app.config.web3formsKey : '',
                traffic_source: app.trafficSource || 'direct',
                page_url: window.location.href,
                page_path: window.location.pathname,
                page_referrer: document.referrer || '',
                landing_page: window.OnlinuumLanding ? window.OnlinuumLanding.url : '',
                landing_referrer: window.OnlinuumLanding ? window.OnlinuumLanding.referrer : '',
                utm_source: queryParams.get('utm_source') || '',
                utm_medium: queryParams.get('utm_medium') || '',
                utm_campaign: queryParams.get('utm_campaign') || '',
                utm_term: queryParams.get('utm_term') || '',
                utm_content: queryParams.get('utm_content') || '',
                gclid: queryParams.get('gclid') || '',
                fbclid: queryParams.get('fbclid') || '',
                msclkid: queryParams.get('msclkid') || '',
                analytics_consent: analyticsConsentState,
                botcheck: ''
            }, payload))
        })
        .then(function(res) { return res.json(); })
        .then(function(data) {
            if (!data || !data.success) {
                throw new Error('Web3Forms request failed');
            }

            if (typeof onSuccess === 'function') {
                onSuccess({
                    submitBtn: submitBtn,
                    originalText: originalText,
                    response: data
                });
            } else {
                submitBtn.textContent = cmsT('form_sent', 'Sent!');
                setTimeout(function() {
                    submitBtn.textContent = originalText;
                    submitBtn.disabled = false;
                }, 3000);
            }

            return true;
        })
        .catch(function() {
            submitBtn.textContent = cmsT('form_error_try_again', 'Error. Try again.');
            submitBtn.disabled = false;
            setTimeout(function() {
                submitBtn.textContent = originalText;
            }, 3000);
            return false;
        });
    }

    function initSidebarWidgetForms() {
        document.querySelectorAll('.sidebar-content .widget').forEach(function(widget) {
            var inputs = widget.querySelectorAll('input.form-input, textarea.form-input, select.form-input');
            var legalChecks = widget.querySelectorAll('.legal-consent-input[required]');
            var submitBtn = widget.querySelector('button.btn-primary.btn-full');

            if (inputs.length === 0 || !submitBtn) return;
            if (widget.querySelector('form')) return;

            // Inline error next to the submit button instead of a browser alert
            function showError(message, field) {
                var box = widget.querySelector('.widget-form-error');
                if (!box) {
                    box = document.createElement('p');
                    box.className = 'cart-field-error widget-form-error';
                    box.setAttribute('role', 'alert');
                    submitBtn.parentNode.insertBefore(box, submitBtn);
                }
                box.textContent = message || '';
                if (field) {
                    field.setAttribute('aria-invalid', 'true');
                    field.focus();
                }
            }

            submitBtn.addEventListener('click', function(e) {
                var formData = {};
                var hasEmail = false;
                var page;
                var isQuickContact;
                var subject;
                var uncheckedLegal = Array.from(legalChecks).find(function(input) { return !input.checked; });

                e.preventDefault();

                showError('');
                widget.querySelectorAll('[aria-invalid="true"]').forEach(function(el) { el.removeAttribute('aria-invalid'); });
                if (uncheckedLegal) {
                    showError(uncheckedLegal.dataset.error || cmsT('form_legal_required', 'Please confirm the required legal notice.'), uncheckedLegal);
                    return;
                }

                inputs.forEach(function(input) {
                    var name = input.name || input.type || input.tagName.toLowerCase();
                    var value = input.value.trim();

                    if (name === 'email' || input.type === 'email') {
                        formData.email = value;
                        hasEmail = true;
                    } else if (name === 'name' || (input.type === 'text' && !formData.name)) {
                        formData.name = value;
                    } else if (name === 'phone' || input.type === 'tel') {
                        formData.phone = value;
                    } else if (name === 'message' || input.tagName === 'TEXTAREA') {
                        formData.message = value;
                    } else if (name === 'source' || input.tagName === 'SELECT') {
                        formData.source = value;
                    }
                });

                if (!hasEmail || !formData.email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.email)) {
                    showError(cmsT('form_email_invalid', 'Please enter a valid email address.'), widget.querySelector('input[type="email"]'));
                    return;
                }

                page = document.title || window.location.pathname;
                isQuickContact = inputs.length <= 2;
                subject = isQuickContact
                    ? 'Quick Contact from ' + page
                    : 'Contact Form from ' + page;

                submitWeb3Form({
                    subject: subject,
                    from_name: formData.name || 'Website Visitor',
                    replyto: formData.email,
                    name: formData.name || '',
                    email: formData.email,
                    message: formData.message || '(no message)',
                    phone: formData.phone || '',
                    source: formData.source || '',
                    cta_clicked: app.contactCta || '',
                    privacy_ack: legalChecks.length ? 'yes' : ''
                }, submitBtn, function(state) {
                    app.pushDL?.('contact', {
                        form_type: isQuickContact ? 'quick_contact' : 'full_form',
                        page: page
                    });

                    inputs.forEach(function(input) {
                        if (input.tagName === 'SELECT') {
                            input.selectedIndex = 0;
                            input.dispatchEvent(new Event('change', { bubbles: true }));
                            return;
                        }

                        input.value = '';
                    });
                    legalChecks.forEach(function(input) {
                        input.checked = false;
                    });

                    submitBtn.textContent = cmsT('form_sent', 'Sent!');
                    setTimeout(function() {
                        submitBtn.textContent = state.originalText;
                        submitBtn.disabled = false;
                    }, 3000);
                });
            });
        });
    }

    function initForms() {
        if (app.formsInitialized) return;
        app.formsInitialized = true;

        initSidebarTabs();
        normalizeCtaButtons();
        setupGlobalCtaActions();
        initSidebarShare();
        initSourceSelectDropdowns();
        initSidebarWidgetForms();
    }

    app.openContactSidebar = openContactSidebar;
    app.openOrderSidebar = openOrderSidebar;
    app.initSourceSelectDropdowns = initSourceSelectDropdowns;
    app.submitWeb3Form = submitWeb3Form;
    app.initForms = initForms;
})();
