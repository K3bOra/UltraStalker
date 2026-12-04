(function () {
  "use strict";

  const stage = document.getElementById("personStage");
  const title = document.getElementById("personName");
  const summary = document.getElementById("personSummary");
  const status = document.getElementById("personStatus");
  const filters = document.getElementById("personFilters");
  const grid = document.getElementById("personCredits");
  const more = document.getElementById("personMore");
  const confirm = document.getElementById("personSearchConfirm");
  const pageSize = 24;
  const profiles = new Map();
  let filter = "all";
  let limit = pageSize;
  let credits = [];
  let pendingTitle = "";
  let view = 0;

  function element(tag, text) {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    return node;
  }

  function imageFor(path, size) {
    return /^\/[\w.-]+$/.test(path || "") ? "https://image.tmdb.org/t/p/" + size + path : "";
  }

  function getProfile(id) {
    if (!profiles.has(id)) {
      const language = window.USLang?.ar ? "ar" : "en-US";
      const request = window.USEngine.tmdbGet("person/" + id, { language, append_to_response: "combined_credits" }).then((data) => {
        if (!data?.id || !Array.isArray(data.combined_credits?.cast)) {
          profiles.delete(id);
          return null;
        }
        return data;
      });
      profiles.set(id, request);
      if (profiles.size > 20) profiles.delete(profiles.keys().next().value);
    }
    return profiles.get(id);
  }

  function buildCredits(rows) {
    const byTitle = new Map();
    for (const work of rows) {
      const type = work.media_type;
      const name = (type === "movie" ? work.title || work.original_title : work.name || work.original_name)?.trim();
      if (!work.id || !name || (type !== "movie" && type !== "tv") || work.adult) continue;
      const key = type + ":" + work.id;
      const date = type === "movie" ? work.release_date : work.first_air_date;
      const role = work.character?.trim();
      if (!byTitle.has(key)) byTitle.set(key, { name, type, date: date || "", poster: work.poster_path, roles: new Set() });
      if (role) byTitle.get(key).roles.add(role);
    }
    return [...byTitle.values()].sort((a, b) => b.date.localeCompare(a.date) || a.name.localeCompare(b.name));
  }

  function creditButton(work) {
    const button = element("button");
    button.type = "button";
    button.className = "person-work";
    const frame = element("span");
    frame.className = "person-work-frame";
    const poster = element("img");
    poster.alt = "";
    poster.loading = "lazy";
    poster.decoding = "async";
    const fallback = posterFallback(work.type === "tv" ? "series" : "vod");
    poster.addEventListener("error", () => { poster.src = fallback; }, { once: true });
    poster.src = imageFor(work.poster, "w342") || fallback;
    frame.append(poster);

    const copy = element("span");
    copy.className = "person-work-copy";
    const label = element("strong", work.name);
    label.dir = "auto";
    const meta = [work.type === "tv" ? "Series" : "Movie", work.date.slice(0, 4)].filter(Boolean).join(" · ");
    copy.append(label, element("small", meta));
    if (work.roles.size) {
      const role = element("span", [...work.roles].join(" / "));
      role.dir = "auto";
      copy.append(role);
    }
    button.append(frame, copy);
    button.addEventListener("click", () => {
      pendingTitle = work.name;
      document.getElementById("personSearchWork").textContent = work.name;
      confirm.returnValue = "";
      confirm.showModal();
    });
    return button;
  }

  function renderCredits() {
    const shown = filter === "all" ? credits : credits.filter((work) => work.type === filter);
    for (const button of filters.querySelectorAll("button")) {
      button.setAttribute("aria-pressed", String(button.dataset.filter === filter));
    }
    grid.replaceChildren(...shown.slice(0, limit).map(creditButton));
    if (!shown.length) grid.append(element("p", "No acting credits listed."));
    more.hidden = shown.length <= limit;
  }

  function saveListPosition() {
    const state = history.state;
    if (state?.view === "person") history.replaceState({ ...state, personFilter: filter, personLimit: limit }, document.title);
  }

  function showPortrait(photo, name) {
    const portrait = document.getElementById("personPortrait");
    if (!photo) {
      portrait.textContent = name.trim().charAt(0);
      return;
    }
    const img = element("img");
    img.alt = "";
    img.addEventListener("error", () => {
      if (portrait.firstChild === img) portrait.textContent = name.trim().charAt(0);
    }, { once: true });
    img.src = photo;
    portrait.replaceChildren(img);
  }

  async function show(state, focus = false) {
    if (!state.person || !/^[1-9]\d{0,8}$/.test(String(state.person.id))) return;
    const person = state.person;
    setLocalPageMode(false);
    setDeepMode(false);
    document.body.classList.remove("ph-search");
    document.getElementById("dkBar")?.classList.remove("searching");
    hideStages();
    const current = ++view;
    stage.classList.remove("hidden");
    title.textContent = person.name;
    showPortrait(person.photo, person.name);
    document.getElementById("personFacts").textContent = "";
    summary.textContent = "";
    status.textContent = "Loading profile and acting credits…";
    document.getElementById("personFilmography").hidden = true;
    grid.replaceChildren();
    filter = state.personFilter || "all";
    limit = state.personLimit || pageSize;
    if (focus) title.focus({ preventScroll: true });

    const data = await getProfile(person.id);
    if (current !== view) return;
    if (!data) {
      const retry = element("button", "Try again");
      retry.type = "button";
      retry.className = "mini-back";
      retry.addEventListener("click", () => show(history.state, true));
      status.replaceChildren(element("p", "This profile couldn’t be loaded."), retry);
      return;
    }
    title.textContent = data.name || person.name;
    showPortrait(imageFor(data.profile_path, "h632") || person.photo, title.textContent);
    const facts = [];
    if (data.birthday) {
      const formatter = new Intl.DateTimeFormat(document.documentElement.lang || "en", { dateStyle: "long", timeZone: "UTC" });
      const birth = new Date(data.birthday);
      if (Number.isFinite(birth.getTime())) facts.push("Born " + formatter.format(birth));
    }
    if (data.place_of_birth) facts.push(data.place_of_birth);
    document.getElementById("personFacts").textContent = facts.join(" · ");
    summary.textContent = data.biography?.trim() || "No biography available.";
    credits = buildCredits(data.combined_credits.cast);
    status.textContent = "";
    document.getElementById("personFilmography").hidden = false;
    renderCredits();
    if (!focus) restoreScroll(state.scrollY);
  }

  filters.addEventListener("click", (event) => {
    const button = event.target.closest("[data-filter]");
    if (!button || button.dataset.filter === filter) return;
    filter = button.dataset.filter;
    limit = pageSize;
    saveListPosition();
    renderCredits();
  });
  more.addEventListener("click", () => {
    const firstNewCard = limit;
    limit += pageSize;
    saveListPosition();
    renderCredits();
    grid.querySelectorAll("button")[firstNewCard]?.focus({ preventScroll: true });
  });
  document.getElementById("personBack").addEventListener("click", () => internalBack(showCategories));
  confirm.addEventListener("close", () => {
    const query = pendingTitle;
    pendingTitle = "";
    if (confirm.returnValue === "search" && query) runSearch(query);
  });

  window.USPerson = {
    open(person) {
      const data = { id: person.id, name: person.name, photo: person.photo };
      pushView("person", { person: data });
      show(history.state, true);
    },
    show,
    hide() {
      view++;
      stage.classList.add("hidden");
      if (confirm.open) confirm.close("cancel");
    },
  };
})();
