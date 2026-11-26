import { useEffect, useState } from "react";
import {
  addDefaultCategories,
  createCategory,
  deleteCategory,
  fetchCategories,
  updateCategory,
} from "../../api";
import { useCurrency, useMoney } from "../../lib/currency";
import "../../style/Categories.css";

const TYPES = [
  { id: "expense", label: "Расходы" },
  { id: "income", label: "Доходы" },
];

export default function CategoriesPage() {
  const cur = useCurrency();
  const [cats, setCats] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [type, setType] = useState("expense");

  // форма новой основной категории
  const [name, setName] = useState("");
  const [budget, setBudget] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetchCategories()
      .then((d) => !cancelled && setCats(d))
      .catch((e) => !cancelled && setError(e.message))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, []);

  const tops = cats.filter((c) => c.type === type && c.parentId == null);
  const childrenOf = (id) => cats.filter((c) => c.parentId === id);

  const run = async (fn) => {
    setError("");
    try {
      return await fn();
    } catch (e) {
      setError(e.message);
      return null;
    }
  };

  const addTop = async (e) => {
    e.preventDefault();
    setBusy(true);
    const created = await run(() =>
      createCategory({
        name,
        type,
        // бюджет только у расходов и только если введён
        budget: type === "expense" && budget.trim() !== "" ? budget : undefined,
      }),
    );
    setBusy(false);
    if (created) {
      setCats((prev) => [...prev, created]);
      setName("");
      setBudget("");
    }
  };

  const addSub = async (parentId, subName) => {
    const created = await run(() => createCategory({ name: subName, parentId }));
    if (created) setCats((prev) => [...prev, created]);
    return !!created;
  };

  const save = async (id, payload) => {
    const updated = await run(() => updateCategory(id, payload));
    if (updated) setCats((prev) => prev.map((c) => (c.id === id ? updated : c)));
    return !!updated;
  };

  const remove = async (id) => {
    const ok = await run(async () => {
      await deleteCategory(id);
      return true;
    });
    // подкатегории на сервере удаляются вместе с основной
    if (ok) setCats((prev) => prev.filter((c) => c.id !== id && c.parentId !== id));
    return !!ok;
  };

  const addDefaults = async () => {
    setBusy(true);
    const list = await run(() => addDefaultCategories(type));
    setBusy(false);
    if (list) setCats(list);
  };

  return (
    <div className="cat-page">
      <h1 className="cat-title">Категории</h1>

      <div className="cat-tabs" role="tablist">
        {TYPES.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={type === t.id}
            className={type === t.id ? "active" : ""}
            onClick={() => setType(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>

      {error && <div className="cat-error">{error}</div>}

      <form className="cat-add" onSubmit={addTop}>
        <h2>Новая категория ({type === "expense" ? "расход" : "доход"})</h2>
        <div className="cat-add-row">
          <input
            placeholder="Название, например «Продукты»"
            value={name}
            maxLength={60}
            onChange={(e) => setName(e.target.value)}
          />
          {type === "expense" && (
            <input
              type="number"
              min="0"
              step="0.01"
              placeholder={`Бюджет в месяц, ${cur} (необязательно)`}
              value={budget}
              onChange={(e) => setBudget(e.target.value)}
            />
          )}
          <button type="submit" disabled={busy || !name.trim()}>
            Добавить
          </button>
        </div>
      </form>

      {loading && <div className="cat-muted">Загрузка…</div>}

      {!loading && tops.length === 0 && (
        <div className="cat-empty">
          <p>
            Пока нет категорий {type === "expense" ? "расходов" : "доходов"}. Создайте свою или
            добавьте стандартный набор.
          </p>
          <button onClick={addDefaults} disabled={busy}>
            Добавить стандартные категории
          </button>
        </div>
      )}

      <div className="cat-list">
        {tops.map((c) => (
          <TopCard
            key={c.id}
            cat={c}
            subs={childrenOf(c.id)}
            onAddSub={addSub}
            onSave={save}
            onRemove={remove}
          />
        ))}
      </div>
    </div>
  );
}

/* ---------- карточка основной категории с подкатегориями ---------- */
function TopCard({ cat, subs, onAddSub, onSave, onRemove }) {
  const fmt = useMoney();
  const [mode, setMode] = useState("view"); // view | edit | confirm
  const [name, setName] = useState(cat.name);
  const [budget, setBudget] = useState(cat.budget ?? "");
  const [subName, setSubName] = useState("");
  const [adding, setAdding] = useState(false);

  const startEdit = () => {
    setName(cat.name);
    setBudget(cat.budget ?? "");
    setMode("edit");
  };

  const submitEdit = async (e) => {
    e.preventDefault();
    const payload = { name };
    if (cat.type === "expense") payload.budget = String(budget).trim() === "" ? null : budget;
    if (await onSave(cat.id, payload)) setMode("view");
  };

  const submitSub = async (e) => {
    e.preventDefault();
    if (await onAddSub(cat.id, subName)) {
      setSubName("");
      setAdding(false);
    }
  };

  return (
    <section className="cat-card">
      {mode === "edit" ? (
        <form className="cat-edit" onSubmit={submitEdit}>
          <input value={name} maxLength={60} onChange={(e) => setName(e.target.value)} />
          {cat.type === "expense" && (
            <input
              type="number"
              min="0"
              step="0.01"
              placeholder="Бюджет в месяц (пусто = без бюджета)"
              value={budget}
              onChange={(e) => setBudget(e.target.value)}
            />
          )}
          <button type="submit" className="cat-btn-main">
            Сохранить
          </button>
          <button type="button" className="cat-btn-ghost" onClick={() => setMode("view")}>
            Отмена
          </button>
        </form>
      ) : (
        <div className="cat-head">
          <div className="cat-name">{cat.name}</div>
          {cat.type === "expense" &&
            (cat.budget != null ? (
              <span className="cat-chip cat-chip-budget">
                Бюджет: {fmt(cat.budget)} / мес
              </span>
            ) : (
              <span className="cat-chip">Без бюджета</span>
            ))}

          <div className="cat-actions">
            {mode === "confirm" ? (
              <>
                <span className="cat-confirm-text">
                  {subs.length > 0 ? "Удалить вместе с подкатегориями?" : "Удалить категорию?"}
                </span>
                <button className="cat-btn-danger" onClick={() => onRemove(cat.id)}>
                  Да
                </button>
                <button className="cat-btn-ghost" onClick={() => setMode("view")}>
                  Нет
                </button>
              </>
            ) : (
              <>
                <button className="cat-btn-ghost" onClick={() => setAdding((v) => !v)}>
                  + Подкатегория
                </button>
                <button className="cat-btn-ghost" onClick={startEdit}>
                  Изменить
                </button>
                <button className="cat-btn-ghost" onClick={() => setMode("confirm")}>
                  Удалить
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {(subs.length > 0 || adding) && (
        <ul className="cat-subs">
          {subs.map((s) => (
            <SubRow key={s.id} sub={s} onSave={onSave} onRemove={onRemove} />
          ))}
          {adding && (
            <li>
              <form className="cat-sub-add" onSubmit={submitSub}>
                <input
                  autoFocus
                  placeholder="Название подкатегории"
                  value={subName}
                  maxLength={60}
                  onChange={(e) => setSubName(e.target.value)}
                />
                <button type="submit" className="cat-btn-main" disabled={!subName.trim()}>
                  Добавить
                </button>
              </form>
            </li>
          )}
        </ul>
      )}
    </section>
  );
}

/* ---------- строка подкатегории ---------- */
function SubRow({ sub, onSave, onRemove }) {
  const [mode, setMode] = useState("view"); // view | edit | confirm
  const [name, setName] = useState(sub.name);

  const submit = async (e) => {
    e.preventDefault();
    if (await onSave(sub.id, { name })) setMode("view");
  };

  if (mode === "edit") {
    return (
      <li>
        <form className="cat-sub-add" onSubmit={submit}>
          <input autoFocus value={name} maxLength={60} onChange={(e) => setName(e.target.value)} />
          <button type="submit" className="cat-btn-main">
            Сохранить
          </button>
          <button type="button" className="cat-btn-ghost" onClick={() => setMode("view")}>
            Отмена
          </button>
        </form>
      </li>
    );
  }

  return (
    <li className="cat-sub">
      <span>{sub.name}</span>
      <span className="cat-actions">
        {mode === "confirm" ? (
          <>
            <span className="cat-confirm-text">Удалить?</span>
            <button className="cat-btn-danger" onClick={() => onRemove(sub.id)}>
              Да
            </button>
            <button className="cat-btn-ghost" onClick={() => setMode("view")}>
              Нет
            </button>
          </>
        ) : (
          <>
            <button className="cat-btn-ghost" onClick={() => setMode("edit")}>
              Изменить
            </button>
            <button className="cat-btn-ghost" onClick={() => setMode("confirm")}>
              Удалить
            </button>
          </>
        )}
      </span>
    </li>
  );
}