(() => {
    'use strict';

    const $ = (selector, context = document) => context.querySelector(selector);
    const $$ = (selector, context = document) => [...context.querySelectorAll(selector)];
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    // Safe wrappers: localStorage can be unavailable (private mode, embedded previews)
    const safeGet = (key) => {
        try {
            return JSON.parse(localStorage.getItem(key));
        } catch {
            return null;
        }
    };

    const safeSet = (key, value) => {
        try {
            localStorage.setItem(key, JSON.stringify(value));
        } catch {
            /* storage unavailable: data lasts only for this visit */
        }
    };

    /* =====================================================
       0. IMAGE FALLBACK
       If an image file is missing, draw a colored jewel placeholder
       so the page never looks empty. Logs the missing path in the console.
       ===================================================== */
    const placeholder = (seed) => {
        const hue = [...seed].reduce((sum, char) => sum + char.charCodeAt(0), 0) % 360;
        const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="hsl(${hue},55%,82%)"/><stop offset="1" stop-color="hsl(${(hue + 50) % 360},60%,62%)"/></linearGradient></defs><rect width="400" height="300" fill="url(#g)"/><path d="M200 70c-60 0-90 40-90 90s40 85 90 85 90-35 90-85-30-90-90-90zm0 22c10 0 17 7 17 17s-7 17-17 17-17-7-17-17 7-17 17-17z" fill="none" stroke="rgba(255,255,255,.75)" stroke-width="8"/><path d="M170 215l30 40 30-40-30-20z" fill="rgba(255,255,255,.85)"/></svg>`;
        return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    };

    $$('img').forEach((img) => {
        const useFallback = () => {
            if (img.dataset.fallback) return;
            console.warn(`Image not found: ${img.getAttribute('src')}`);
            img.dataset.fallback = '1';
            img.src = placeholder(img.getAttribute('src') || 'x');
        };

        if (img.complete && img.naturalWidth === 0) useFallback();
        else img.addEventListener('error', useFallback, { once: true });
    });

    /* =====================================================
       1. RESPONSIVE MENU (hamburger)
       ===================================================== */
    const menuButton = $('#menu-button');
    const mainNav = $('#main-nav');

    const setMenu = (open) => {
        mainNav.classList.toggle('is-open', open);
        menuButton.setAttribute('aria-expanded', String(open));
        menuButton.setAttribute('aria-label', open ? 'Cerrar menú' : 'Abrir menú');
        $('.material-symbols-outlined', menuButton).textContent = open ? 'close' : 'menu';
    };

    menuButton.addEventListener('click', () => setMenu(!mainNav.classList.contains('is-open')));
    $$('a', mainNav).forEach((link) => link.addEventListener('click', () => setMenu(false)));
    document.addEventListener('keydown', (event) => {
        if (event.key === 'Escape') setMenu(false);
    });

    /* =====================================================
       2. FAVORITES (saved in localStorage)
       ===================================================== */
    const FAVORITES_KEY = 'verobella-favorites';
    const favoritesButton = $('#favorites-button');
    const favoritesCount = $('#favorites-count');
    const savedFavorites = safeGet(FAVORITES_KEY);
    const favorites = new Set(Array.isArray(savedFavorites) ? savedFavorites : []);

    const updateFavoritesCount = () => {
        favoritesCount.textContent = favorites.size;
        favoritesCount.classList.toggle('is-empty', favorites.size === 0);
        favoritesButton.classList.toggle('has-favorites', favorites.size > 0);
    };

    $$('.gallery-card').forEach((card) => {
        const button = $('.favorite-button', card);
        const id = card.dataset.id;

        const setState = (active) => {
            button.setAttribute('aria-pressed', String(active));
            button.setAttribute('aria-label', active ? 'Quitar de favoritos' : 'Añadir a favoritos');
        };

        setState(favorites.has(id));

        button.addEventListener('click', () => {
            const active = !favorites.has(id);
            if (active) favorites.add(id);
            else favorites.delete(id);
            setState(active);
            safeSet(FAVORITES_KEY, [...favorites]);
            updateFavoritesCount();
        });
    });

    updateFavoritesCount();

    /* =====================================================
       3. COLLECTION: price filter + sorting
       ===================================================== */
    const PRICE_LIMIT = 1000;
    const collectionGrid = $('#collection-grid');
    const filterButtons = $$('.filter-button');
    const sortSelect = $('#sort-select');
    const collectionCards = $$('.gallery-card', collectionGrid);
    let activeFilter = 'all';

    const matchesFilter = (card) => {
        const price = Number(card.dataset.price);
        if (activeFilter === 'under') return price < PRICE_LIMIT;
        if (activeFilter === 'over') return price >= PRICE_LIMIT;
        return true;
    };

    const renderCollection = () => {
        const sorted = [...collectionCards];
        if (sortSelect.value === 'asc') sorted.sort((a, b) => Number(a.dataset.price) - Number(b.dataset.price));
        if (sortSelect.value === 'desc') sorted.sort((a, b) => Number(b.dataset.price) - Number(a.dataset.price));

        let visible = 0;
        sorted.forEach((card) => {
            const show = matchesFilter(card);
            card.hidden = !show;
            if (show) visible++;
            collectionGrid.appendChild(card);
        });

        $('#empty-message').hidden = visible > 0;
        $('#filter-count').textContent = `Mostrando ${visible} de ${collectionCards.length} productos`;
    };

    filterButtons.forEach((button) => button.addEventListener('click', () => {
        activeFilter = button.dataset.filter;
        filterButtons.forEach((b) => b.classList.toggle('is-active', b === button));
        renderCollection();
    }));

    sortSelect.addEventListener('change', renderCollection);
    renderCollection();

    /* =====================================================
       4. CUSTOMER REVIEWS: carousel + new review form
       ===================================================== */
    const REVIEWS_KEY = 'verobella-reviews';
    const MAX_SAVED_REVIEWS = 20;
    const AUTO_DELAY = 6000;

    const carousel = $('#reviews-carousel');
    const dotsContainer = $('.carousel-dots', carousel);
    const slides = $$('.review', carousel);
    let dots = [];
    let current = 0;
    let paused = false;
    let timer = null;

    const buildDots = () => {
        dotsContainer.replaceChildren();
        dots = slides.map((_, index) => {
            const dot = document.createElement('button');
            dot.type = 'button';
            dot.className = 'carousel-dot';
            dot.setAttribute('aria-label', `Mostrar opinión ${index + 1}`);
            dot.addEventListener('click', () => go(index));
            dotsContainer.appendChild(dot);
            return dot;
        });
    };

    const show = (index) => {
        current = (index + slides.length) % slides.length;
        slides.forEach((slide, i) => slide.classList.toggle('is-active', i === current));
        dots.forEach((dot, i) => {
            dot.classList.toggle('is-active', i === current);
            dot.setAttribute('aria-current', String(i === current));
        });
    };

    const startAutoplay = () => {
        if (reduceMotion) return;
        clearInterval(timer);
        timer = setInterval(() => {
            if (!paused && !document.hidden) show(current + 1);
        }, AUTO_DELAY);
    };

    // Manual navigation: show the slide and restart the timer
    const go = (index) => {
        show(index);
        startAutoplay();
    };

    const addReview = ({ name, rating, comment }) => {
        const figure = document.createElement('figure');
        figure.className = 'review';

        const stars = document.createElement('p');
        stars.className = 'review-stars';
        stars.setAttribute('aria-label', `${rating} de 5 estrellas`);
        stars.textContent = '★'.repeat(rating) + '☆'.repeat(5 - rating);

        // textContent (not innerHTML) so visitors cannot inject HTML
        const quote = document.createElement('blockquote');
        quote.textContent = comment;

        const caption = document.createElement('figcaption');
        caption.textContent = name;

        figure.append(stars, quote, caption);
        slides[slides.length - 1].after(figure);
        slides.push(figure);
        buildDots();
        show(current);
    };

    $('.carousel-button-prev', carousel).addEventListener('click', () => go(current - 1));
    $('.carousel-button-next', carousel).addEventListener('click', () => go(current + 1));

    // Pause the automatic rotation while the visitor is interacting
    ['mouseenter', 'focusin'].forEach((type) => carousel.addEventListener(type, () => {
        paused = true;
    }));
    ['mouseleave', 'focusout'].forEach((type) => carousel.addEventListener(type, () => {
        paused = false;
    }));

    buildDots();
    show(0);
    startAutoplay();

    /* ----- Review form ----- */
    const reviewForm = $('#review-form');
    const reviewName = $('#review-name');
    const reviewComment = $('#review-comment');
    const commentCount = $('#comment-count');
    const reviewMessage = $('#review-message');

    const isValidReview = (review) =>
        review &&
        typeof review.name === 'string' &&
        typeof review.comment === 'string' &&
        Number.isInteger(review.rating) &&
        review.rating >= 1 &&
        review.rating <= 5;

    const storedReviews = safeGet(REVIEWS_KEY);
    const savedReviews = Array.isArray(storedReviews) ? storedReviews.filter(isValidReview) : [];
    savedReviews.forEach(addReview);

    const setReviewMessage = (type, text) => {
        reviewMessage.textContent = text;
        reviewMessage.classList.toggle('is-error', type === 'error');
        reviewMessage.classList.toggle('is-success', type === 'success');
    };

    reviewComment.addEventListener('input', () => {
        commentCount.textContent = reviewComment.value.length;
    });

    reviewForm.addEventListener('submit', (event) => {
        event.preventDefault();

        const name = reviewName.value.trim();
        const comment = reviewComment.value.trim();
        const checkedRating = $('input[name="rating"]:checked', reviewForm);

        reviewName.setAttribute('aria-invalid', 'false');
        reviewComment.setAttribute('aria-invalid', 'false');

        if (name.length < 2) {
            reviewName.setAttribute('aria-invalid', 'true');
            setReviewMessage('error', 'Escribe tu nombre (mínimo 2 letras).');
            reviewName.focus();
            return;
        }

        if (!checkedRating) {
            setReviewMessage('error', 'Elige una valoración de 1 a 5 estrellas.');
            return;
        }

        if (comment.length < 10) {
            reviewComment.setAttribute('aria-invalid', 'true');
            setReviewMessage('error', 'Escribe un comentario de al menos 10 caracteres.');
            reviewComment.focus();
            return;
        }

        const review = { name, rating: Number(checkedRating.value), comment };

        addReview(review);
        savedReviews.push(review);
        safeSet(REVIEWS_KEY, savedReviews.slice(-MAX_SAVED_REVIEWS));
        go(slides.length - 1);

        reviewForm.reset();
        commentCount.textContent = '0';
        setReviewMessage('success', '¡Gracias! Tu opinión ya aparece en el carrusel.');

        carousel.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'nearest' });
    });

    /* =====================================================
       5. OPENING HOURS: "Open now / Closed now"
       Hours come from the data-hours attribute of each row.
       ===================================================== */
    const STORE_TIME_ZONE = 'Europe/Madrid';
    const DAY_INDEX = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
    const hoursRows = $$('#hours-table tr');
    const openStatus = $('#open-status');

    const toMinutes = (time) => {
        const [hours, minutes] = time.split(':').map(Number);
        return hours * 60 + minutes;
    };

    const parseRanges = (value) => {
        if (!value) return [];
        return value.split(',').map((range) => range.split('-').map(toMinutes));
    };

    const getStoreNow = () => {
        const parts = new Intl.DateTimeFormat('en-US', {
            timeZone: STORE_TIME_ZONE,
            weekday: 'short',
            hour: '2-digit',
            minute: '2-digit',
            hourCycle: 'h23'
        }).formatToParts(new Date());
        const get = (type) => parts.find((part) => part.type === type).value;

        return {
            day: DAY_INDEX[get('weekday').slice(0, 3)],
            minutes: Number(get('hour')) * 60 + Number(get('minute'))
        };
    };

    const updateOpeningStatus = () => {
        const { day, minutes } = getStoreNow();
        hoursRows.forEach((row) => row.classList.toggle('is-today', Number(row.dataset.day) === day));

        const todayRow = hoursRows.find((row) => Number(row.dataset.day) === day);
        const ranges = parseRanges(todayRow && todayRow.dataset.hours);
        const isOpen = ranges.some(([start, end]) => minutes >= start && minutes < end);

        openStatus.textContent = isOpen ? 'Abierto ahora' : 'Cerrado ahora';
        openStatus.classList.toggle('is-open', isOpen);
        openStatus.classList.toggle('is-closed', !isOpen);
    };

    updateOpeningStatus();
    setInterval(updateOpeningStatus, 60000);

    /* =====================================================
       6. NEWSLETTER FORM (validation only, no server yet)
       ===================================================== */
    const newsletterForm = $('#newsletter-form');
    const newsletterEmail = $('#newsletter-email');
    const formMessage = $('#form-message');

    newsletterForm.addEventListener('submit', (event) => {
        event.preventDefault();

        const email = newsletterEmail.value.trim();
        const isValid = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);

        newsletterEmail.setAttribute('aria-invalid', String(!isValid));
        formMessage.classList.toggle('is-error', !isValid);
        formMessage.classList.toggle('is-success', isValid);

        if (!isValid) {
            formMessage.textContent = 'Introduce un correo electrónico válido.';
            newsletterEmail.focus();
            return;
        }

        formMessage.textContent = '¡Gracias por suscribirte!';
        newsletterForm.reset();
    });

    /* =====================================================
       7. SCROLL REVEAL (cards and panels fade in once)
       Safety net: after 1.5 s everything is shown, so content
       never stays hidden if the observer does not fire.
       ===================================================== */
    if (!reduceMotion && 'IntersectionObserver' in window) {
        const targets = $$('.gallery-card, .panel');
        const reveal = (element) => element.classList.add('is-visible');

        const revealObserver = new IntersectionObserver((entries, observer) => {
            entries.forEach((entry) => {
                if (entry.isIntersecting) {
                    reveal(entry.target);
                    observer.unobserve(entry.target);
                }
            });
        }, { threshold: 0.05 });

        targets.forEach((element) => {
            element.classList.add('reveal');
            revealObserver.observe(element);
        });

        setTimeout(() => targets.forEach(reveal), 1500);
    }

    /* =====================================================
       8. ACTIVE NAV LINK ON SCROLL
       Sections are listed in page order: the last one that
       has reached the top of the screen is the active one.
       ===================================================== */
    const NAV_SECTIONS = [
        { id: 'hero', href: '#top' },
        { id: 'collection', href: '#collection' },
        { id: 'repair', href: '#repair' },
        { id: 'visit', href: '#contact' },
        { id: 'catalog', href: '#catalog' },
        { id: 'contact', href: '#contact' }
    ];
    const NAV_OFFSET = 140;
    const navLinks = $$('a', mainNav);

    const updateActiveLink = () => {
        const atBottom = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2;
        let activeHref = NAV_SECTIONS[0].href;

        NAV_SECTIONS.forEach(({ id, href }) => {
            const section = document.getElementById(id);
            if (section && section.getBoundingClientRect().top <= NAV_OFFSET) activeHref = href;
        });

        if (atBottom) activeHref = '#contact';

        navLinks.forEach((link) => {
            link.classList.toggle('is-active', link.getAttribute('href') === activeHref);
        });
    };

    window.addEventListener('scroll', updateActiveLink, { passive: true });
    updateActiveLink();

    /* =====================================================
       9. BACK TO TOP BUTTON
       ===================================================== */
    const backToTop = $('#back-to-top');

    window.addEventListener('scroll', () => {
        backToTop.classList.toggle('is-visible', window.scrollY > 600);
    }, { passive: true });

    backToTop.addEventListener('click', () => {
        window.scrollTo({ top: 0, behavior: reduceMotion ? 'auto' : 'smooth' });
    });

    /* =====================================================
       10. INFO WINDOW (benefits + favorites list)
       Clicking a benefit at the top opens a dialog with details.
       Edit the texts below to change what the customer reads.
       ===================================================== */
    const BENEFIT_INFO = {
        certified: {
            title: 'Oro de 18k certificado',
            paragraphs: [
                'Todas nuestras piezas están fabricadas en oro de 18 quilates (750 milésimas).',
                'Cada joya lleva su contraste oficial, que garantiza la pureza del metal.',
                'Si lo necesitas, te entregamos un certificado de autenticidad con tu compra.'
            ]
        },
        shipping: {
            title: 'Envío gratuito',
            paragraphs: [
                'El envío es gratis en todos los pedidos superiores a 500€.',
                'Preparamos tu pedido en 24-48 horas y lo enviamos en un paquete asegurado y con seguimiento.',
                'También puedes recogerlo gratis en nuestra tienda.'
            ]
        },
        gift: {
            title: 'Envoltorio de regalo',
            paragraphs: [
                'Todos los pedidos incluyen un envoltorio de regalo sin coste adicional.',
                'Puedes añadir una tarjeta con tu mensaje y la preparamos para que llegue lista para regalar.'
            ]
        },
        repair: {
            title: 'Servicio de reparación',
            paragraphs: [
                'Reparamos tus joyas en nuestro taller: cadenas rotas, cierres, engarces y ajuste de tallas.',
                'Tráenos la pieza a la tienda y te damos un presupuesto sin compromiso.'
            ],
            action: { label: 'Llamar ahora', href: 'tel:+34487374334' }
        }
    };

    const infoDialog = $('#info-dialog');
    const infoTitle = $('#info-title');
    const infoBody = $('#info-body');
    const infoAction = $('#info-action');

    const showInfo = (info) => {
        infoTitle.textContent = info.title;
        infoBody.replaceChildren(...info.paragraphs.map((text) => {
            const paragraph = document.createElement('p');
            paragraph.textContent = text;
            return paragraph;
        }));

        infoAction.hidden = !info.action;
        if (info.action) {
            infoAction.textContent = info.action.label;
            infoAction.href = info.action.href;
        }

        infoDialog.showModal();
    };

    const openInfo = (key) => {
        if (BENEFIT_INFO[key]) showInfo(BENEFIT_INFO[key]);
    };

    $$('.benefit').forEach((benefit) => {
        benefit.addEventListener('click', () => openInfo(benefit.dataset.info));
    });

    // Header heart: list the saved favorites in the same dialog
    favoritesButton.addEventListener('click', () => {
        const favoriteNames = $$('.gallery-card')
            .filter((card) => favorites.has(card.dataset.id))
            .map((card) => $('.card-name', card).textContent);

        showInfo({
            title: 'Tus favoritos',
            paragraphs: favoriteNames.length > 0
                ? favoriteNames
                : ['Todavía no has guardado ninguna joya. Pulsa el corazón de una pieza para añadirla.']
        });
    });

    $('#info-close').addEventListener('click', () => infoDialog.close());

    // Clicking the dark area outside the window closes it
    infoDialog.addEventListener('click', (event) => {
        if (event.target === infoDialog) infoDialog.close();
    });

    /* =====================================================
       11. JEWELRY CATALOG (CRUD)
       Create, Read, Update and Delete jewels.
       The list is saved as JSON in localStorage.
       ===================================================== */
    const CATALOG_KEY = 'verobella-catalog';

    const IMAGE_FILES = [
        'mostsell.jpg', 'mostsell2.jpg', 'mostsell3.jpg',
        'jewelry.jpg', 'jewelry2.jpg', 'jewelry3.jpg',
        'product.jpg', 'product2.jpg', 'product3.jpg', 'product4.jpg'
    ];

    const DEFAULT_JEWELS = [
        { id: 1, name: 'Collar de oro de 18k, Diamante', price: 1800, image: 'mostsell.jpg' },
        { id: 2, name: 'Collar de oro blanco de 18k, Estrellas', price: 760, image: 'mostsell2.jpg' },
        { id: 3, name: 'Collar de oro de 18k, Aro', price: 530, image: 'mostsell3.jpg' },
        { id: 4, name: 'Collar de oro de 18k, Esmeralda', price: 920, image: 'jewelry.jpg' },
        { id: 5, name: 'Collar de oro de 18k, Zafiro', price: 730, image: 'jewelry2.jpg' },
        { id: 6, name: 'Collar de oro de 18k, Rubí', price: 1190, image: 'jewelry3.jpg' },
        { id: 7, name: 'Collar de oro de 18k, Cadena', price: 1320, image: 'product.jpg' },
        { id: 8, name: 'Collar de oro de 18k, Sol', price: 630, image: 'product2.jpg' },
        { id: 9, name: 'Collar de oro de 18k, Cruz', price: 1480, image: 'product3.jpg' },
        { id: 10, name: 'Collar de oro de 18k, Cadena trenzada', price: 2989, image: 'product4.jpg' }
    ];

    const crudForm = $('#crud-form');
    const crudFormTitle = $('#crud-form-title');
    const crudId = $('#crud-id');
    const crudName = $('#crud-name');
    const crudPrice = $('#crud-price');
    const crudImage = $('#crud-image');
    const crudSubmit = $('#crud-submit');
    const crudCancel = $('#crud-cancel');
    const crudReset = $('#crud-reset');
    const crudMessage = $('#crud-message');
    const crudCount = $('#crud-count');
    const crudList = $('#crud-list');
    const crudEmpty = $('#crud-empty');

    const isValidJewel = (jewel) =>
        jewel &&
        Number.isInteger(jewel.id) &&
        typeof jewel.name === 'string' &&
        Number.isFinite(jewel.price) &&
        jewel.price > 0 &&
        typeof jewel.image === 'string';

    // READ: load the saved JSON, or use the default list the first time
    const loadJewels = () => {
        const stored = safeGet(CATALOG_KEY);
        if (Array.isArray(stored)) return stored.filter(isValidJewel);
        return DEFAULT_JEWELS.map((jewel) => ({ ...jewel }));
    };

    let jewels = loadJewels();

    const saveJewels = () => safeSet(CATALOG_KEY, jewels);

    const formatPrice = (price) => `${price.toLocaleString('de-DE')}€`;

    const setCrudMessage = (type, text) => {
        crudMessage.textContent = text;
        crudMessage.classList.toggle('is-error', type === 'error');
        crudMessage.classList.toggle('is-success', type === 'success');
    };

    IMAGE_FILES.forEach((file) => {
        const option = document.createElement('option');
        option.value = file;
        option.textContent = file;
        crudImage.appendChild(option);
    });

    const resetCrudForm = () => {
        crudForm.reset();
        crudId.value = '';
        crudFormTitle.textContent = 'Añadir una joya';
        crudSubmit.textContent = 'Añadir joya';
        crudCancel.hidden = true;
    };

    // READ: draw every jewel as a card
    const renderCatalog = () => {
        crudList.replaceChildren();

        jewels.forEach((jewel) => {
            const card = document.createElement('article');
            card.className = 'gallery-card card-collection';

            const imageBox = document.createElement('div');
            imageBox.className = 'card-image';

            const image = document.createElement('img');
            image.src = `img/${jewel.image}`;
            image.alt = jewel.name;
            image.addEventListener('error', () => {
                if (!image.dataset.fallback) {
                    image.dataset.fallback = '1';
                    image.src = placeholder(jewel.image);
                }
            }, { once: true });
            imageBox.appendChild(image);

            const body = document.createElement('div');
            body.className = 'card-body';

            const name = document.createElement('p');
            name.className = 'card-name';
            name.textContent = jewel.name;

            const price = document.createElement('p');
            price.className = 'card-price';
            price.textContent = formatPrice(jewel.price);

            const actions = document.createElement('div');
            actions.className = 'crud-actions';

            const editButton = document.createElement('button');
            editButton.type = 'button';
            editButton.className = 'crud-button';
            editButton.textContent = 'Editar';
            editButton.addEventListener('click', () => startEdit(jewel.id));

            const deleteButton = document.createElement('button');
            deleteButton.type = 'button';
            deleteButton.className = 'crud-button crud-button-danger';
            deleteButton.textContent = 'Eliminar';
            deleteButton.addEventListener('click', () => deleteJewel(jewel.id));

            actions.append(editButton, deleteButton);
            body.append(name, price, actions);
            card.append(imageBox, body);
            crudList.appendChild(card);
        });

        crudEmpty.hidden = jewels.length > 0;
        crudCount.textContent = `${jewels.length} joyas en el catálogo`;
    };

    // UPDATE (step 1): fill the form with the jewel to edit
    const startEdit = (id) => {
        const jewel = jewels.find((item) => item.id === id);
        if (!jewel) return;

        crudId.value = jewel.id;
        crudName.value = jewel.name;
        crudPrice.value = jewel.price;
        crudImage.value = jewel.image;
        crudFormTitle.textContent = 'Editar joya';
        crudSubmit.textContent = 'Guardar cambios';
        crudCancel.hidden = false;
        setCrudMessage('', '');
        crudForm.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' });
        crudName.focus();
    };

    // DELETE: remove the jewel after asking for confirmation
    const deleteJewel = (id) => {
        const jewel = jewels.find((item) => item.id === id);
        if (!jewel) return;
        if (!window.confirm(`¿Seguro que quieres eliminar "${jewel.name}"?`)) return;

        jewels = jewels.filter((item) => item.id !== id);
        saveJewels();
        if (Number(crudId.value) === id) resetCrudForm();
        renderCatalog();
        setCrudMessage('success', 'Joya eliminada del catálogo.');
    };

    // CREATE and UPDATE (step 2): the same form does both
    crudForm.addEventListener('submit', (event) => {
        event.preventDefault();

        const name = crudName.value.trim();
        const price = Number(crudPrice.value);

        if (name.length < 2) {
            setCrudMessage('error', 'Escribe un nombre de al menos 2 letras.');
            crudName.focus();
            return;
        }

        if (crudPrice.value === '' || !Number.isFinite(price) || price <= 0) {
            setCrudMessage('error', 'Escribe un precio mayor que 0.');
            crudPrice.focus();
            return;
        }

        if (crudId.value === '') {
            // CREATE: new id = highest id + 1
            const newId = jewels.reduce((max, item) => Math.max(max, item.id), 0) + 1;
            jewels.push({ id: newId, name, price, image: crudImage.value });
            setCrudMessage('success', '¡Joya añadida al catálogo!');
        } else {
            // UPDATE: change the jewel that has this id
            const jewel = jewels.find((item) => item.id === Number(crudId.value));
            if (jewel) {
                jewel.name = name;
                jewel.price = price;
                jewel.image = crudImage.value;
            }
            setCrudMessage('success', '¡Cambios guardados!');
        }

        saveJewels();
        resetCrudForm();
        renderCatalog();
    });

    crudCancel.addEventListener('click', () => {
        resetCrudForm();
        setCrudMessage('', '');
    });

    crudReset.addEventListener('click', () => {
        if (!window.confirm('Se borrarán tus cambios y volverá el catálogo inicial. ¿Continuar?')) return;
        jewels = DEFAULT_JEWELS.map((jewel) => ({ ...jewel }));
        saveJewels();
        resetCrudForm();
        renderCatalog();
        setCrudMessage('success', 'Catálogo restaurado.');
    });

    renderCatalog();
})();