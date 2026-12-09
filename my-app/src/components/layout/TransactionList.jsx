import "../../style/TransactionList.css";
import { useEffect, useRef, useState } from "react";
import {
  fetchTransactions,
  addTransaction,
  updateTransaction,
  deleteTransaction,
  fetchCategories,
  fetchAccounts,
  fetchAccountsSummary,
} from "../../api";
import TransactionStats from "./TransactionStats";
import UndoToast from "./UndoToast";
import Notice from "./Notice";
import useDebounce from "../../hooks/useDebounce";
import TransactionForm from "./TransactionForm";
import { useCurrency, formatMoney } from "../../lib/currency";

export default function TransactionList() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState(null);
  const [filter, setFilter] = useState("all");
  const [sort, setSort] = useState("date-desc");
  const [deleted, setDeleted] = useState(null);
  const [notice, setNotice] = useState(null);

  const showNotice = (text) => setNotice({ id: Date.now(), text });

  const [search, setSearch] = useState("");
  const debouncedSearch = useDebounce(search, 400);
  const [searching, setSearching] = useState(false);
  const firstLoadDone = useRef(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [categories, setCategories] = useState([]);
  const [accounts, setAccounts] = useState([]);
  const [totalBalance, setTotalBalance] = useState(undefined);

  const retry = () => {
    setError("");
    setLoading(true);
    setReloadKey((k) => k + 1);
  };

  useEffect(() => {
    const controller = new AbortController();
    const load = async () => {
      setSearching(true);
      try {
        const data = await fetchTransactions({
          search: debouncedSearch,
          signal: controller.signal,
        });
        setItems(data);
        setError("");
        firstLoadDone.current = true;
      } catch (err) {
        if (controller.signal.aborted) return;
        if (!firstLoadDone.current) {
          setError(err.message);
        } else {
          showNotice(`Не удалось выполнить поиск: ${err.message}`);
        }
      } finally {
        if (!controller.signal.aborted) {
          setSearching(false);
          setLoading(false);
        }
      }
    };
    load();
    return () => controller.abort();
  }, [debouncedSearch, reloadKey]);

  useEffect(() => {
    fetchCategories()
      .then(setCategories)
      .catch(() => {});
  }, []);

  useEffect(() => {
    fetchAccounts()
      .then(setAccounts)
      .catch(() => {});
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    fetchAccountsSummary(controller.signal)
      .then((s) => {
        if (!controller.signal.aborted) setTotalBalance(s.total);
      })
      .catch(() => {});
    return () => controller.abort();
  }, [items]); // пересчитывается при любом изменении списка операций

  const handleSave = async (data) => {
    if (editing) {
      const saved = await updateTransaction(editing.id, data);
      setItems((prev) => prev.map((t) => t.id === saved.id ? saved : t));
      setEditing((current) => current === editing ? null : current);
    } else {
      const saved = await addTransaction(data);
      setItems((prev) => [saved, ...prev]);
    }
  };

  const startEdit = (t) => setEditing(t);

  const handleDelete = async (id) => {
    const index = items.findIndex((t) => t.id === id);
    const item = items[index];
    if (!item || item.readOnly || item.pending) return;
    setItems((prev) => prev.map((t) => t.id === id ? { ...t, pending: true } : t));
    if (editing?.id === id) setEditing(null);
    try {
      await deleteTransaction(id);
      setItems((prev) => prev.filter((t) => t.id !== id));
      setDeleted({ item, index });
    } catch (err) {
      setItems((prev) => prev.map((t) => t.id === id ? { ...t, pending: false } : t));
      showNotice(`Не удалось удалить: ${err.message}`);
    }
  };

  const handleUndo = async () => {
    const { item, index } = deleted;
    setDeleted(null);
    const { id, pending, ...data } = item;
    const tempId = Date.now();
    setItems((prev) => {
      const next = [...prev];
      next.splice(Math.min(index, next.length), 0, {
        ...data,
        id: tempId,
        pending: true,
      });
      return next;
    });
    try {
      const saved = await addTransaction(data);
      setItems((prev) => prev.map((t) => (t.id === tempId ? saved : t)));
    } catch (err) {
      setItems((prev) => prev.filter((t) => t.id !== tempId));
      showNotice(`Не удалось восстановить: ${err.message}`);
    }
  };

  const baseCurrency = useCurrency();

  const visible = items
    .filter((t) => filter === "all" || t.type === filter)
    .sort((a, b) => {
      if (sort === "date-desc") return b.date.localeCompare(a.date);
      if (sort === "date-asc") {
        if (!a.date || !b.date) return Number(!a.date) - Number(!b.date);
        return a.date.localeCompare(b.date);
      }
      if (sort === "amount-desc") return b.amount - a.amount;
      return a.amount - b.amount;
    });

  if (loading) {
    return (
      <div className="tx">
        <div className="tx-state" role="status">
          <div className="tx-spinner" />
          <p>Загружаем операции…</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="tx">
        <div className="tx-state" role="alert">
          <p className="tx-state-error">{error}</p>
          <button className="tx-btn" onClick={retry}>
            Повторить
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="tx">
      <TransactionStats items={items} totalBalance={totalBalance} />

      <div className="tx-layout">
        <TransactionForm
          key={editing?.id ?? "new"}
          editing={editing}
          categories={categories}
          accounts={accounts}
          onSubmit={handleSave}
          onCancel={() => setEditing(null)}
        />

        <section className="tx-main">
          <div className="tx-search">
            <input
              type="search"
              placeholder="Поиск по описанию и категории"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="Поиск"
            />
            {(searching || search !== debouncedSearch) && (
              <span className="tx-search-status">Ищем…</span>
            )}
          </div>

          <div className="tx-bar">
            <div className="tx-tabs">
              {[
                ["all", "Все"],
                ["income", "Доходы"],
                ["expense", "Расходы"],
                ["deposit", "Вклады"],
              ].map(([value, label]) => (
                <button
                  key={value}
                  className={filter === value ? "on" : ""}
                  onClick={() => setFilter(value)}
                >
                  {label}
                </button>
              ))}
            </div>
            <select value={sort} onChange={(e) => setSort(e.target.value)}>
              <option value="date-desc">Сначала новые</option>
              <option value="date-asc">Сначала старые</option>
              <option value="amount-desc">Сумма: по убыванию</option>
              <option value="amount-asc">Сумма: по возрастанию</option>
            </select>
          </div>

          {visible.length === 0 ? (
            <p className="tx-empty">
              {debouncedSearch
                ? `По запросу «${debouncedSearch}» ничего не найдено.`
                : "Ничего нет. Добавьте операцию через форму."}
            </p>
          ) : (
            <ul className="tx-list">
              {visible.map((t) => {
                const isDeposit = t.type === "deposit";
                const readOnly = t.readOnly || isDeposit;
                const outgoing = isDeposit ? t.direction === "out" : t.type === "expense";
                const tone = outgoing ? "expense" : "income";
                const account = accounts.find((a) => a.id === t.accountId);

                return (
                  <li
                    key={t.id}
                    className={`${readOnly ? "tx-readonly" : ""} ${editing?.id === t.id ? "editing" : ""} ${t.pending ? "pending" : ""}`}
                  >
                    <div className={`tx-dot ${tone}`}>
                      {(t.category || t.description || "?")[0]}
                    </div>
                    <div className="tx-info">
                      <b>{t.description || t.category || "Без названия"}</b>
                      <small>
                        {t.category || "Без категории"} ·{" "}
                        {t.date ? new Date(t.date).toLocaleDateString("ru-RU", { timeZone: "UTC" }) : "Без даты"}
                        {account && ` · ${account.name}`}
                      </small>
                    </div>
                    <div className={`tx-sum ${tone}`}>
                      {outgoing ? "−" : "+"}
                      {formatMoney(t.amount, t.currency || baseCurrency)}
                    </div>
                    {!readOnly && (
                      <>
                        <button
                          className="tx-icon"
                          onClick={() => startEdit(t)}
                          disabled={t.pending || editing?.id === t.id}
                          title="Редактировать"
                        >
                          ✎
                        </button>
                        <button
                          className="tx-icon del"
                          onClick={() => handleDelete(t.id)}
                          disabled={t.pending}
                          title="Удалить"
                        >
                          ✕
                        </button>
                      </>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
      {notice && (
        <Notice
          key={notice.id}
          message={notice.text}
          onClose={() => setNotice(null)}
        />
      )}

      {deleted && (
        <UndoToast
          key={deleted.item.id}
          message="Операция удалена"
          onUndo={handleUndo}
          onClose={() => setDeleted(null)}
        />
      )}
    </div>
  );
}
