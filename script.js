import vocabulary, { categoryLabels } from './vocabulary.js';
import grammarTopics from './grammar.js';
import grammarB2Topics from './grammar-b2.js';
import studyPlan from './plan.js';
import * as srs from './srs.js';
import { initSync, scheduleSync } from './sync.js';

const SESSION_SIZE = 5;
const THEME_KEY = 'wordGameTheme';
const PLAN_PROGRESS_KEY = 'wordGamePlanProgress.v1';
const GRAMMAR_PROGRESS_KEY = 'wordGameGrammarProgress.v1';
const GRAMMAR_ROADMAP = [
    { stage: 'Основи', topicIds: ['parts-of-speech'] },
    { stage: 'Часи', topicIds: ['present-tenses', 'past-tenses', 'future-tenses', 'stative-verbs', 'tense-contrasts'] },
    { stage: 'Структури', topicIds: ['conditionals', 'reported-speech', 'passive-voice', 'modal-verbs', 'causative', 'participle-clauses'] },
    { stage: 'Нюанси значення', topicIds: ['past-habits', 'be-get-used-to', 'wishes-regrets', 'future-plans'] },
    { stage: 'Лексична граматика', topicIds: ['comparing', 'get-phrases', 'giving-advice', 'infinitive-forms', 'gerund-infinitive', 'make-vs-do', 'articles', 'countable-uncountable', 'quantifiers', 'each-every-both', 'prepositions', 'adjectives-adverbs'] },
];
const CATEGORY_ORDER = ['mixed', ...Object.keys(vocabulary)];
const categoryChipLabels = { mixed: 'Змішано (усі теми)', ...categoryLabels };

let currentCategoryKey = 'mixed';
let sentenceGameMode = false;
let sessionStreak = 0;
let selectedEnglish = null;
let selectedTranslation = null;

const categorySelectEl = document.getElementById('categorySelect');
const englishListEl = document.getElementById('englishWords');
const translationListEl = document.getElementById('translatedWords');
const wordsCountEl = document.getElementById('wordsInTheList');
const wordsLeftEl = document.getElementById('wordsLeft');
const sessionStreakEl = document.getElementById('sessionStreak');
const statusEl = document.getElementById('status');
const streakCountEl = document.getElementById('streakCount');
const themeToggleEl = document.getElementById('themeToggle');
const grammarListEl = document.getElementById('grammarList');
const grammarSearchInputEl = document.getElementById('grammarSearchInput');
const progressListEl = document.getElementById('progressList');
const planListEl = document.getElementById('planList');

function buildPool(key) {
    if (key === 'mixed') {
        return Object.keys(vocabulary).flatMap(catKey =>
            vocabulary[catKey].map(pair => ({ ...pair, _cat: catKey }))
        );
    }
    return vocabulary[key].map(pair => ({ ...pair, _cat: key }));
}

function shuffle(array) {
    return array.sort(() => Math.random() - 0.5);
}

function loadWords() {
    englishListEl.innerHTML = '';
    translationListEl.innerHTML = '';

    const pool = buildPool(currentCategoryKey);
    const selectedPairs = srs.pickSessionWords(pool, SESSION_SIZE);

    selectedPairs.forEach((pair, index) => {
        const li = document.createElement('li');
        li.textContent = sentenceGameMode ? `${pair.english} (${pair.translation})` : pair.english;
        li.style.gridRow = index + 1;
        li.addEventListener('click', () => selectEnglish(li, pair));
        englishListEl.appendChild(li);
    });

    shuffle([...selectedPairs]).forEach((pair, index) => {
        const li = document.createElement('li');
        li.textContent = sentenceGameMode ? pair.sentence : pair.translation;
        li.style.gridRow = index + 1;
        li.addEventListener('click', () => selectTranslation(li, pair));
        translationListEl.appendChild(li);
    });

    updateSessionBar();
}

function updateSessionBar() {
    const pool = buildPool(currentCategoryKey);
    const stats = srs.getCategoryStats(pool);

    wordsCountEl.textContent = stats.total;
    wordsLeftEl.textContent = stats.due;
    sessionStreakEl.textContent = sessionStreak;
    streakCountEl.textContent = srs.getStreak().count;

    statusEl.textContent = stats.due === 0
        ? 'Усі слова цієї категорії повторені! Можна продовжити практику заздалегідь. 🎉'
        : '';
}

function selectEnglish(element, pair) {
    clearSelections('englishWords');
    element.classList.add('selected');
    selectedEnglish = pair;
    checkMatch();
}

function selectTranslation(element, pair) {
    clearSelections('translatedWords');
    element.classList.add('selected');
    selectedTranslation = pair;
    checkMatch();
}

function checkMatch() {
    if (!(selectedEnglish && selectedTranslation)) return;

    const englishElement = document.querySelector('.left .selected');
    const translationElement = document.querySelector('.right .selected');
    const correct = selectedEnglish === selectedTranslation;

    srs.recordResult(selectedEnglish, correct);

    if (correct) {
        englishElement.classList.add('correct');
        translationElement.classList.add('correct');
        sessionStreak++;
        updateSessionBar();
        setTimeout(loadWords, 700);
    } else {
        englishElement.classList.add('wrong');
        translationElement.classList.add('wrong');
        sessionStreak = 0;
        updateSessionBar();
        setTimeout(() => {
            clearSelections('englishWords');
            clearSelections('translatedWords');
        }, 700);
    }

    selectedEnglish = null;
    selectedTranslation = null;
}

function clearSelections(columnId) {
    document.querySelectorAll(`#${columnId} .selected`).forEach(item => {
        item.classList.remove('selected', 'wrong', 'correct');
    });
}

function renderCategoryChips() {
    categorySelectEl.innerHTML = '';
    CATEGORY_ORDER.forEach(key => {
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.className = `chip${key === currentCategoryKey ? ' active' : ''}`;
        chip.textContent = categoryChipLabels[key] || key;
        chip.addEventListener('click', () => {
            currentCategoryKey = key;
            renderCategoryChips();
            loadWords();
        });
        categorySelectEl.appendChild(chip);
    });
}

function wireModeToggle() {
    document.querySelectorAll('.mode-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            document.querySelectorAll('.mode-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            sentenceGameMode = btn.dataset.mode === 'sentence';
            loadWords();
        });
    });
}

function switchTab(name) {
    document.querySelectorAll('.tab').forEach(tab => tab.classList.toggle('active', tab.dataset.tab === name));
    document.querySelectorAll('.view').forEach(view => view.classList.toggle('hidden', view.id !== `view-${name}`));
    if (name === 'progress') renderProgress();
    if (name === 'plan') renderPlan();
}

function wireTabs() {
    document.querySelectorAll('.tab').forEach(tab => {
        tab.addEventListener('click', () => switchTab(tab.dataset.tab));
    });
}

function wireGrammarSearch() {
    if (!grammarSearchInputEl) return;
    grammarSearchInputEl.addEventListener('input', () => {
        filterGrammarList(grammarSearchInputEl.value);
    });
}

function wireTheme() {
    const saved = localStorage.getItem(THEME_KEY);
    const initial = saved || (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
    applyTheme(initial);

    themeToggleEl.addEventListener('click', () => {
        const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
        localStorage.setItem(THEME_KEY, next);
        applyTheme(next);
    });
}

function applyTheme(theme) {
    document.documentElement.dataset.theme = theme;
    themeToggleEl.textContent = theme === 'dark' ? '☀️' : '🌙';
}

function normalizeAnswer(str) {
    return str.trim().toLowerCase().replace(/\s+/g, ' ').replace(/[.,!?;:]+$/, '');
}

function isCorrectAnswer(input, answer) {
    const accepted = answer.split('/').map(normalizeAnswer);
    return accepted.includes(normalizeAnswer(input));
}

function loadGrammarProgress() {
    try {
        return JSON.parse(localStorage.getItem(GRAMMAR_PROGRESS_KEY)) || {};
    } catch {
        return {};
    }
}

function saveGrammarProgress(progress) {
    try {
        localStorage.setItem(GRAMMAR_PROGRESS_KEY, JSON.stringify(progress));
    } catch {
        // localStorage unavailable - progress just won't persist
    }
}

function recordExerciseResult(topicId, index, correct) {
    if (!topicId) return;
    const progress = loadGrammarProgress();
    if (!progress[topicId]) progress[topicId] = {};
    progress[topicId][index] = correct;
    saveGrammarProgress(progress);
    scheduleSync();
    refreshRoadmap();
}

function clearExerciseResults(topicId, indices) {
    if (!topicId) return;
    const progress = loadGrammarProgress();
    const topicProgress = progress[topicId];
    if (!topicProgress) return;
    indices.forEach(index => delete topicProgress[index]);
    saveGrammarProgress(progress);
    scheduleSync();
    refreshRoadmap();
}

function getTopicExerciseStats(topicId, total) {
    const progress = loadGrammarProgress();
    const topicProgress = progress[topicId] || {};
    const correct = Object.values(topicProgress).filter(Boolean).length;
    const attempted = Object.keys(topicProgress).length;
    return { correct, attempted, total };
}

function applyExerciseResult(item, feedback, correct, answer) {
    item.classList.remove('exercise-correct', 'exercise-wrong');
    item.classList.add(correct ? 'exercise-correct' : 'exercise-wrong');
    feedback.textContent = correct ? '✓ Правильно' : `✗ Правильна відповідь: ${answer.split('/')[0].trim()}`;
}

function checkExercise(item, input, feedback, answer, topicId, index) {
    const correct = isCorrectAnswer(input.value, answer);
    applyExerciseResult(item, feedback, correct, answer);
    recordExerciseResult(topicId, index, correct);
    return correct;
}

function buildExerciseBlock(exercises, topicId, indices, headingText) {
    const realIndices = indices || exercises.map((_, i) => i);
    const savedProgress = (loadGrammarProgress()[topicId]) || {};
    let restoredCount = 0;
    let restoredCorrect = 0;

    const wrap = document.createElement('div');
    wrap.className = 'exercise-block';

    const heading = document.createElement('div');
    heading.className = 'exercise-heading';
    heading.textContent = headingText || 'Практичні вправи';
    wrap.appendChild(heading);

    const entries = exercises.map((ex, index) => {
        const item = document.createElement('div');
        item.className = 'exercise-item';

        const sentenceEl = document.createElement('div');
        sentenceEl.className = 'exercise-sentence';
        const [before, after] = ex.sentence.split('____');
        sentenceEl.appendChild(document.createTextNode(before));
        const input = document.createElement('input');
        input.type = 'text';
        input.className = 'exercise-input';
        input.autocomplete = 'off';
        input.spellcheck = false;
        sentenceEl.appendChild(input);
        sentenceEl.appendChild(document.createTextNode(after ?? ''));
        item.appendChild(sentenceEl);

        if (ex.hint) {
            const hintEl = document.createElement('div');
            hintEl.className = 'exercise-hint';
            hintEl.textContent = `💡 ${ex.hint}`;
            item.appendChild(hintEl);
        }

        const feedback = document.createElement('div');
        feedback.className = 'exercise-feedback';
        item.appendChild(feedback);

        const savedResult = savedProgress[realIndices[index]];
        if (savedResult !== undefined) {
            applyExerciseResult(item, feedback, savedResult, ex.answer);
            restoredCount++;
            if (savedResult) restoredCorrect++;
        }

        const runCheck = () => checkExercise(item, input, feedback, ex.answer, topicId, realIndices[index]);
        input.addEventListener('keydown', e => {
            if (e.key === 'Enter') runCheck();
        });

        wrap.appendChild(item);
        return { item, input, feedback, runCheck };
    });
    const checkers = entries.map(entry => entry.runCheck);

    const actions = document.createElement('div');
    actions.className = 'exercise-actions';

    const checkBtn = document.createElement('button');
    checkBtn.type = 'button';
    checkBtn.className = 'exercise-check-btn';
    checkBtn.textContent = 'Перевірити всі';

    const scoreEl = document.createElement('span');
    scoreEl.className = 'exercise-score';
    if (restoredCount > 0) {
        scoreEl.textContent = `${restoredCorrect} / ${checkers.length} правильно`;
    }

    checkBtn.addEventListener('click', () => {
        const correctCount = checkers.filter(runCheck => runCheck()).length;
        scoreEl.textContent = `${correctCount} / ${checkers.length} правильно`;
    });

    const resetBtn = document.createElement('button');
    resetBtn.type = 'button';
    resetBtn.className = 'exercise-reset-btn';
    resetBtn.textContent = '↺ Скинути прогрес';

    resetBtn.addEventListener('click', () => {
        if (!confirm('Скинути прогрес цієї вправи? Усі введені відповіді та позначки правильно/неправильно буде видалено.')) return;
        clearExerciseResults(topicId, realIndices);
        entries.forEach(({ item, input, feedback }) => {
            input.value = '';
            item.classList.remove('exercise-correct', 'exercise-wrong');
            feedback.textContent = '';
        });
        scoreEl.textContent = '';
    });

    actions.appendChild(checkBtn);
    actions.appendChild(resetBtn);
    actions.appendChild(scoreEl);
    wrap.appendChild(actions);

    return wrap;
}

// Given some <section> elements (already parsed via DOMParser, e.g. from a
// grammar-b2/*.html reference page) and the owning grammar topic, build a
// namespaced + reference-rewritten .b2-embed wrapper ready to inject into
// the app's grammar accordion. Namespacing every id in the cloned subtree
// (section anchors, SVG marker/defs ids, etc.) means simultaneously-open
// cards never collide, and all same-subtree references to those ids are
// rewritten accordingly; cross-page links are rewritten to point back at
// grammar-b2/ and open in a new tab.
function buildRichEmbedWrap(sections, topic, namespace) {
    const wrap = document.createElement('div');
    wrap.className = 'b2-embed';
    sections.forEach(section => {
        wrap.appendChild(document.importNode(section, true));
    });

    const idMap = new Map();
    wrap.querySelectorAll('[id]').forEach(el => {
        const oldId = el.getAttribute('id');
        const newId = `${namespace || topic.id}-${oldId}`;
        idMap.set(oldId, newId);
        el.setAttribute('id', newId);
    });

    if (idMap.size) {
        const urlRefAttrs = ['fill', 'stroke', 'marker-start', 'marker-end', 'marker-mid', 'clip-path', 'mask'];
        const hrefRefAttrs = ['href', 'xlink:href'];
        const rewriteUrlRef = (value) => value.replace(/url\(\s*(['"]?)#([^'")\s]+)\1\s*\)/g, (match, quote, id) => {
            return idMap.has(id) ? `url(${quote}#${idMap.get(id)}${quote})` : match;
        });

        wrap.querySelectorAll('*').forEach(el => {
            urlRefAttrs.forEach(attr => {
                const val = el.getAttribute(attr);
                if (val && val.includes('url(')) {
                    el.setAttribute(attr, rewriteUrlRef(val));
                }
            });

            const styleVal = el.getAttribute('style');
            if (styleVal && styleVal.includes('url(')) {
                el.setAttribute('style', rewriteUrlRef(styleVal));
            }

            hrefRefAttrs.forEach(attr => {
                const val = el.getAttribute(attr);
                if (val && val.startsWith('#')) {
                    const id = val.slice(1);
                    if (idMap.has(id)) {
                        el.setAttribute(attr, `#${idMap.get(id)}`);
                    }
                }
            });
        });
    }

    wrap.querySelectorAll('a[href]').forEach(a => {
        const href = a.getAttribute('href');
        if (!href.startsWith('http') && !href.startsWith('#') && !href.startsWith('/') && !href.startsWith('mailto:')) {
            a.setAttribute('href', `grammar-b2/${href}`);
        }
        a.target = '_blank';
        a.rel = 'noopener';
    });

    return wrap;
}

// Renders a topic's subtopics (e.g. present-tenses -> Present Simple /
// Continuous / Perfect / Perfect Continuous) interleaved with their own
// practice exercises, followed by a final "mix" exercise block for
// reinforcement. Each subtopic's explanation starts collapsed; its rich
// (b2-embed) content is fetched lazily on first expand, sharing a single
// fetch of the ref page across all subtopics of this card.
function renderGrammarSubtopics(body, topic) {
    let pageSectionsPromise = null;
    function getPageSections() {
        if (!pageSectionsPromise) {
            pageSectionsPromise = fetch(`grammar-b2/${topic.refPage}`)
                .then(res => {
                    if (!res.ok) throw new Error('Failed to fetch reference page');
                    return res.text();
                })
                .then(html => {
                    const doc = new DOMParser().parseFromString(html, 'text/html');
                    const map = new Map();
                    doc.querySelectorAll('main section.section').forEach(s => map.set(s.id, s));
                    return map;
                })
                .catch(err => {
                    pageSectionsPromise = null; // allow retry on next call
                    throw err;
                });
        }
        return pageSectionsPromise;
    }

    const exercises = topic.exercises || [];

    topic.subtopics.forEach(subtopic => {
        const subWrap = document.createElement('div');
        subWrap.className = 'grammar-subtopic';

        const subDetails = document.createElement('details');
        subDetails.className = 'grammar-subtopic-rule';

        const subSummary = document.createElement('summary');
        subSummary.textContent = subtopic.label;
        subDetails.appendChild(subSummary);

        let subBody = document.createElement('div');
        subBody.className = 'grammar-subtopic-rule-body';

        if (subtopic.rules?.length) {
            const subUl = document.createElement('ul');
            subUl.className = 'grammar-rules';
            subtopic.rules.forEach(rule => {
                const li = document.createElement('li');
                li.textContent = rule;
                subUl.appendChild(li);
            });
            subBody.appendChild(subUl);
        }

        if (subtopic.examples?.length) {
            const subExWrap = document.createElement('div');
            subExWrap.className = 'grammar-examples';
            subtopic.examples.forEach(ex => {
                const exEl = document.createElement('div');
                exEl.className = 'grammar-example';
                exEl.innerHTML = `<span class="ex-en">${ex.en}</span><span class="ex-uk">${ex.uk}</span>`;
                subExWrap.appendChild(exEl);
            });
            subBody.appendChild(subExWrap);
        }

        subDetails.appendChild(subBody);

        subDetails.addEventListener('toggle', () => {
            if (!topic.refPage || !subDetails.open || subDetails.dataset.richLoaded || subDetails.dataset.richLoading) return;
            subDetails.dataset.richLoading = 'true';
            getPageSections()
                .then(map => {
                    const section = map.get(subtopic.id);
                    if (!section) throw new Error('Section not found for subtopic');
                    const wrap = buildRichEmbedWrap([section], topic, `${topic.id}-${subtopic.id}`);
                    subBody.replaceWith(wrap);
                    subBody = wrap;
                    subDetails.dataset.richLoaded = 'true';
                    delete subDetails.dataset.richLoading;
                })
                .catch(() => {
                    // Network error, 404, missing section id, etc — keep the plain
                    // fallback content and allow a retry next time this subtopic opens.
                    delete subDetails.dataset.richLoading;
                });
        });

        subWrap.appendChild(subDetails);

        const matches = exercises
            .map((ex, i) => ({ ex, i }))
            .filter(pair => pair.ex.group === subtopic.id);
        if (matches.length) {
            subWrap.appendChild(buildExerciseBlock(matches.map(pair => pair.ex), topic.id, matches.map(pair => pair.i)));
        }

        body.appendChild(subWrap);
    });

    const mixMatches = exercises
        .map((ex, i) => ({ ex, i }))
        .filter(pair => pair.ex.group === 'mix');
    if (mixMatches.length) {
        const mixHeading = document.createElement('div');
        mixHeading.className = 'grammar-mix-heading';
        mixHeading.textContent = '🔀 Мікс — закріплення';
        body.appendChild(mixHeading);

        const MIX_LEVEL_LABELS = {
            1: '🟢 Рівень 1 — базовий',
            2: '🟡 Рівень 2 — середній',
            3: '🔴 Рівень 3 — складний',
        };
        [1, 2, 3].forEach(level => {
            const levelMatches = mixMatches.filter(pair => (pair.ex.difficulty || 1) === level);
            if (levelMatches.length) {
                body.appendChild(buildExerciseBlock(
                    levelMatches.map(pair => pair.ex),
                    topic.id,
                    levelMatches.map(pair => pair.i),
                    MIX_LEVEL_LABELS[level],
                ));
            }
        });
    }
}

function buildGrammarCard(topic) {
    const card = document.createElement('details');
    card.className = 'grammar-card';
    if (topic.id) card.dataset.topicId = topic.id;
    card.dataset.searchText = `${topic.title} ${topic.titleEn || ''}`.toLowerCase();

    card.addEventListener('toggle', () => {
        if (!card.open) return;
        document.querySelectorAll('.grammar-card').forEach(other => {
            if (other !== card) other.open = false;
        });
    });

    const summary = document.createElement('summary');
    summary.innerHTML = `<span class="grammar-icon">${topic.icon || '📘'}</span><span class="grammar-title-block"><span>${topic.title}</span>${topic.titleEn ? `<span class="grammar-title-en">${topic.titleEn}</span>` : ''}</span>`;
    card.appendChild(summary);

    const body = document.createElement('div');
    body.className = 'grammar-body';

    const p = document.createElement('p');
    p.className = 'grammar-summary';
    p.textContent = topic.summary;
    body.appendChild(p);

    let rulesEl = null;
    if (topic.subtopics?.length) {
        renderGrammarSubtopics(body, topic);
    } else if (topic.rules?.length) {
        const ul = document.createElement('ul');
        ul.className = 'grammar-rules';
        topic.rules.forEach(rule => {
            const li = document.createElement('li');
            li.textContent = rule;
            ul.appendChild(li);
        });
        body.appendChild(ul);
        rulesEl = ul;
    }

    if (topic.groups?.length) {
        const grid = document.createElement('div');
        grid.className = 'grammar-groups';
        topic.groups.forEach(group => {
            const item = document.createElement('div');
            item.className = 'grammar-group';
            item.innerHTML = `<strong>${group.name}</strong><span class="grammar-group-words">${group.words}</span><em class="grammar-group-example">${group.example}</em>`;
            grid.appendChild(item);
        });
        body.appendChild(grid);
    }

    if (!topic.subtopics?.length && topic.examples?.length) {
        const exWrap = document.createElement('div');
        exWrap.className = 'grammar-examples';
        topic.examples.forEach(ex => {
            const exEl = document.createElement('div');
            exEl.className = 'grammar-example';
            exEl.innerHTML = `<span class="ex-en">${ex.en}</span><span class="ex-uk">${ex.uk}</span>`;
            exWrap.appendChild(exEl);
        });
        body.appendChild(exWrap);
    }

    if (topic.note) {
        const note = document.createElement('div');
        note.className = 'grammar-note';
        const noteTitle = document.createElement('strong');
        noteTitle.textContent = topic.note.title;
        note.appendChild(noteTitle);
        const noteList = document.createElement('ul');
        topic.note.items.forEach(item => {
            const li = document.createElement('li');
            li.textContent = item;
            noteList.appendChild(li);
        });
        note.appendChild(noteList);
        body.appendChild(note);
    }

    if (!topic.subtopics?.length && topic.exercises?.length) {
        body.appendChild(buildExerciseBlock(topic.exercises, topic.id));
    }

    if (topic.category) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'grammar-practice-btn';
        btn.textContent = 'Практикувати ці слова →';
        btn.addEventListener('click', () => {
            currentCategoryKey = topic.category;
            renderCategoryChips();
            loadWords();
            switchTab('practice');
        });
        body.appendChild(btn);
    }

    if (topic.refPage) {
        const link = document.createElement('a');
        link.className = 'grammar-ref-link';
        link.href = `grammar-b2/${topic.refPage}`;
        link.target = '_blank';
        link.rel = 'noopener';
        link.textContent = 'Докладніше: формули й таймлайни →';
        body.appendChild(link);
    }

    if (topic.refPage && rulesEl) {
        card.addEventListener('toggle', () => {
            if (!card.open || card.dataset.richLoaded || card.dataset.richLoading) return;
            card.dataset.richLoading = 'true';
            fetch(`grammar-b2/${topic.refPage}`)
                .then(res => {
                    if (!res.ok) throw new Error('Failed to fetch reference page');
                    return res.text();
                })
                .then(html => {
                    const doc = new DOMParser().parseFromString(html, 'text/html');
                    const sections = doc.querySelectorAll('main section.section');
                    if (!sections.length) {
                        delete card.dataset.richLoading;
                        return;
                    }

                    const wrap = buildRichEmbedWrap(sections, topic);
                    rulesEl.replaceWith(wrap);
                    card.dataset.richLoaded = 'true';
                    delete card.dataset.richLoading;
                })
                .catch(() => {
                    // Network error, 404, file:// etc — keep the plain fallback list,
                    // and allow a retry on the next time the card is opened.
                    delete card.dataset.richLoading;
                });
        });
    }

    card.appendChild(body);
    return card;
}

function findGrammarTopicById(id) {
    return grammarTopics.find(t => t.id === id) || grammarB2Topics.find(t => t.id === id);
}

function openGrammarTopic(topicId) {
    switchTab('grammar');
    requestAnimationFrame(() => {
        const card = grammarListEl.querySelector(`[data-topic-id="${topicId}"]`);
        if (card) {
            card.open = true;
            card.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
    });
}

function getTopicStatus(topic) {
    const total = topic.exercises?.length || 0;
    if (!total) return { correct: 0, attempted: 0, total: 0, status: 'none' };
    const stats = getTopicExerciseStats(topic.id, total);
    const status = stats.correct === total ? 'mastered' : stats.attempted > 0 ? 'in-progress' : 'not-started';
    return { ...stats, status };
}

function buildRoadmapContent(container) {
    container.innerHTML = '';

    const allIds = GRAMMAR_ROADMAP.flatMap(s => s.topicIds);
    const masteredCount = allIds.filter(id => {
        const t = findGrammarTopicById(id);
        return t && getTopicStatus(t).status === 'mastered';
    }).length;
    const percent = Math.round((masteredCount / allIds.length) * 100);

    const summary = document.createElement('div');
    summary.className = 'roadmap-summary';
    summary.innerHTML = `
        <div class="roadmap-summary-title">Роадмап граматики B2</div>
        <div class="progress-bar"><div class="progress-bar-fill" style="width:${percent}%"></div></div>
        <div class="roadmap-summary-meta">${masteredCount} / ${allIds.length} тем опановано (усі вправи правильно)</div>
    `;
    container.appendChild(summary);

    GRAMMAR_ROADMAP.forEach(stage => {
        const stageEl = document.createElement('div');
        stageEl.className = 'roadmap-stage';

        const stageTitle = document.createElement('div');
        stageTitle.className = 'roadmap-stage-title';
        stageTitle.textContent = stage.stage;
        stageEl.appendChild(stageTitle);

        const path = document.createElement('div');
        path.className = 'roadmap-path';

        stage.topicIds.forEach(id => {
            const topic = findGrammarTopicById(id);
            if (!topic) return;
            const info = getTopicStatus(topic);
            const dot = info.status === 'mastered' ? '✓' : info.status === 'in-progress' ? '◐' : '○';

            const node = document.createElement('button');
            node.type = 'button';
            node.className = `roadmap-node roadmap-node--${info.status}`;
            node.innerHTML = `
                <span class="roadmap-node-dot">${dot}</span>
                <span class="roadmap-node-icon">${topic.icon || '📘'}</span>
                <span class="roadmap-node-title"><span class="roadmap-node-title-uk">${topic.title}</span>${topic.titleEn ? `<span class="roadmap-node-title-en">${topic.titleEn}</span>` : ''}</span>
                ${info.total ? `<span class="roadmap-node-score">${info.correct}/${info.total}</span>` : ''}
            `;
            node.addEventListener('click', () => openGrammarTopic(id));
            path.appendChild(node);
        });

        stageEl.appendChild(path);
        container.appendChild(stageEl);
    });
}

function refreshRoadmap() {
    const roadmap = document.getElementById('grammarRoadmap');
    if (roadmap) buildRoadmapContent(roadmap);
}

function renderGrammar() {
    grammarListEl.innerHTML = '';

    const addGroupHeading = text => {
        const heading = document.createElement('div');
        heading.className = 'grammar-group-heading';
        heading.textContent = text;
        grammarListEl.appendChild(heading);
    };

    addGroupHeading('Лексика та основи');
    grammarTopics.forEach(topic => grammarListEl.appendChild(buildGrammarCard(topic)));

    addGroupHeading('Граматика B2');
    const fullReferenceTile = document.createElement('a');
    fullReferenceTile.className = 'grammar-reference-tile';
    fullReferenceTile.href = 'grammar-b2/index.html';
    fullReferenceTile.target = '_blank';
    fullReferenceTile.rel = 'noopener';
    fullReferenceTile.innerHTML = `
        <span class="grammar-reference-tile-icon">📖</span>
        <span class="grammar-reference-tile-text">
            <span class="grammar-reference-tile-title">English Grammar — Complete Reference</span>
            <span class="grammar-reference-tile-desc">Повний довідник з усіх тем B2, окрема сторінка</span>
        </span>
        <span class="grammar-reference-tile-arrow">→</span>
    `;
    grammarListEl.appendChild(fullReferenceTile);

    const roadmap = document.createElement('div');
    roadmap.className = 'roadmap';
    roadmap.id = 'grammarRoadmap';
    grammarListEl.appendChild(roadmap);
    buildRoadmapContent(roadmap);

    GRAMMAR_ROADMAP.forEach(({ stage, topicIds }) => {
        addGroupHeading(stage);
        topicIds.forEach(topicId => {
            const topic = grammarB2Topics.find(t => t.id === topicId);
            if (topic) grammarListEl.appendChild(buildGrammarCard(topic));
        });
    });

    filterGrammarList(grammarSearchInputEl ? grammarSearchInputEl.value : '');
}

function filterGrammarList(query) {
    const q = query.trim().toLowerCase();
    const children = Array.from(grammarListEl.children);

    if (!q) {
        children.forEach(el => { el.style.display = ''; });
        return;
    }

    children.forEach(el => {
        if (el.classList.contains('grammar-reference-tile') || el.id === 'grammarRoadmap') {
            el.style.display = 'none';
        }
    });

    const navigable = children.filter(el =>
        el.classList.contains('grammar-group-heading') || el.classList.contains('grammar-card')
    );

    navigable.forEach(el => {
        if (el.classList.contains('grammar-card')) {
            const matches = (el.dataset.searchText || '').includes(q);
            el.style.display = matches ? '' : 'none';
        }
    });

    navigable.forEach((el, index) => {
        if (!el.classList.contains('grammar-group-heading')) return;
        let anyVisible = false;
        for (let j = index + 1; j < navigable.length; j++) {
            const next = navigable[j];
            if (next.classList.contains('grammar-group-heading')) break;
            if (next.style.display !== 'none') { anyVisible = true; break; }
        }
        el.style.display = anyVisible ? '' : 'none';
    });
}

function pluralDays(n) {
    const mod10 = n % 10;
    const mod100 = n % 100;
    if (mod10 === 1 && mod100 !== 11) return 'день';
    if ([2, 3, 4].includes(mod10) && ![12, 13, 14].includes(mod100)) return 'дні';
    return 'днів';
}

function renderProgress() {
    progressListEl.innerHTML = '';

    const streak = srs.getStreak();
    const streakCard = document.createElement('div');
    streakCard.className = 'progress-card progress-card--streak';
    streakCard.innerHTML = `
        <div class="progress-card-title">Серія днів практики</div>
        <div class="progress-streak-value">🔥 ${streak.count} ${pluralDays(streak.count)}</div>
    `;
    progressListEl.appendChild(streakCard);

    Object.keys(vocabulary).forEach(key => {
        const pool = buildPool(key);
        const stats = srs.getCategoryStats(pool);
        const percent = stats.total ? Math.round((stats.mastered / stats.total) * 100) : 0;

        const card = document.createElement('div');
        card.className = 'progress-card';
        card.innerHTML = `
            <div class="progress-card-title">${categoryLabels[key] || key}</div>
            <div class="progress-bar"><div class="progress-bar-fill" style="width:${percent}%"></div></div>
            <div class="progress-card-meta">
                <span>${stats.mastered} / ${stats.total} вивчено</span>
                <span class="progress-due">${stats.due} на повторення</span>
            </div>
        `;
        progressListEl.appendChild(card);
    });
}

function loadPlanProgress() {
    try {
        return JSON.parse(localStorage.getItem(PLAN_PROGRESS_KEY)) || {};
    } catch {
        return {};
    }
}

function savePlanProgress(progress) {
    try {
        localStorage.setItem(PLAN_PROGRESS_KEY, JSON.stringify(progress));
    } catch {
        // localStorage unavailable - progress just won't persist
    }
}

function goToPlanTask(task) {
    if (task.type === 'practice') {
        currentCategoryKey = task.categoryKey;
        renderCategoryChips();
        loadWords();
        switchTab('practice');
    } else if (task.type === 'grammar') {
        openGrammarTopic(task.topicId);
    } else if (task.type === 'tab') {
        switchTab(task.target);
    }
}

function renderPlan() {
    planListEl.innerHTML = '';

    const progress = loadPlanProgress();
    const doneCount = studyPlan.filter(d => progress[d.day]).length;
    const percent = Math.round((doneCount / studyPlan.length) * 100);

    const summary = document.createElement('div');
    summary.className = 'plan-summary';
    summary.innerHTML = `
        <div class="plan-summary-title">План на ${studyPlan.length} днів</div>
        <div class="progress-bar"><div class="progress-bar-fill" style="width:${percent}%"></div></div>
        <div class="plan-summary-meta">${doneCount} / ${studyPlan.length} днів виконано</div>
    `;
    planListEl.appendChild(summary);

    studyPlan.forEach(dayPlan => {
        const isDone = !!progress[dayPlan.day];

        const card = document.createElement('div');
        card.className = `plan-day${isDone ? ' plan-day-done' : ''}`;

        const header = document.createElement('div');
        header.className = 'plan-day-header';

        const label = document.createElement('label');
        label.className = 'plan-day-check';

        const checkbox = document.createElement('input');
        checkbox.type = 'checkbox';
        checkbox.checked = isDone;
        checkbox.addEventListener('change', () => {
            const p = loadPlanProgress();
            p[dayPlan.day] = checkbox.checked;
            savePlanProgress(p);
            scheduleSync();
            renderPlan();
        });

        const num = document.createElement('span');
        num.className = 'plan-day-number';
        num.textContent = `День ${dayPlan.day}`;

        label.appendChild(checkbox);
        label.appendChild(num);
        header.appendChild(label);

        const title = document.createElement('div');
        title.className = 'plan-day-title';
        title.textContent = dayPlan.title;
        header.appendChild(title);

        card.appendChild(header);

        if (dayPlan.focus) {
            const focus = document.createElement('div');
            focus.className = 'plan-day-focus';
            focus.textContent = dayPlan.focus;
            card.appendChild(focus);
        }

        const tasks = document.createElement('div');
        tasks.className = 'plan-day-tasks';
        dayPlan.tasks.forEach(task => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'plan-task-btn';
            btn.textContent = task.label;
            btn.addEventListener('click', () => goToPlanTask(task));
            tasks.appendChild(btn);
        });
        card.appendChild(tasks);

        planListEl.appendChild(card);
    });
}

function initComponents() {
    initSync();
    wireTheme();
    renderCategoryChips();
    wireModeToggle();
    wireTabs();
    wireGrammarSearch();
    renderGrammar();
    loadWords();
}

initComponents();
