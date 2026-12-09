import { useEffect, useRef, useState } from "react";
import { fetchAccounts } from "../../api/accounts";
import { fetchCategories } from "../../api/categories";
import { fetchDeposits } from "../../api/deposits";
import { createReport, downloadReport } from "../../api/reports";
import { useCurrency } from "../../lib/currency";
import { defaultTitle, getPeriod, initialDraft, toReportParameters, validateSetup } from "./reportSetup";

const loaders = {
  overview: async (signal) => ({ accounts: await fetchAccounts(signal) }),
  operations: async (signal) => {
    const [accounts, categories] = await Promise.all([fetchAccounts(signal), fetchCategories(signal)]);
    return { accounts, categories };
  },
  budget: async (signal) => ({ categories: await fetchCategories(signal) }),
  deposits: async (signal) => ({ deposits: (await fetchDeposits(signal)).deposits }),
};

export default function useReportSetup(item, onReportCreated) {
  const baseCurrency = useCurrency();
  const [draft, setDraft] = useState(() => initialDraft(baseCurrency));
  const [today] = useState(() => new Date());
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState(null);
  const [result, setResult] = useState(null);
  const [pending, setPending] = useState(null);
  const inFlight = useRef(false);
  const load = loaders[item.id];

  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal).then((data) => {
      if (!controller.signal.aborted) setLoaded({ attempt, data });
    }).catch((error) => {
      if (!controller.signal.aborted) setLoaded({ attempt, error: error.message });
    });
    return () => controller.abort();
  }, [load, attempt]);

  function update(changes) {
    if (inFlight.current) return;
    setResult(null);
    setDraft((current) => ({ ...current, ...changes }));
  }

  const source = loaded?.attempt === attempt ? loaded : null;
  const period = getPeriod(draft.preset, draft.from, draft.to, today);
  const title = draft.customTitle ?? defaultTitle(item.title, period);
  const errors = validateSetup(item.id, draft, title, period);
  const ready = Boolean(source?.data) && !Object.keys(errors).length;

  async function run() {
    if (!ready || inFlight.current) return;
    inFlight.current = true;
    setPending("generate");
    setResult(null);
    try {
      const report = await createReport(toReportParameters(item.id, draft, title, period));
      if (report.status !== "COMPLETED") throw new Error(report.error || "Не удалось сформировать отчёт.");
      setResult({ report });
    } catch (error) {
      setResult({ error: error.message });
    } finally {
      inFlight.current = false;
      setPending(null);
      onReportCreated?.();
    }
  }

  async function download() {
    const report = result?.report;
    if (!report || inFlight.current) return;
    inFlight.current = true;
    setPending("download");
    setResult({ report });
    try {
      await downloadReport(report);
    } catch (error) {
      setResult({ report, error: `Не удалось скачать отчёт. ${error.message}` });
    } finally {
      inFlight.current = false;
      setPending(null);
    }
  }

  return {
    draft, update, period, title, errors, ready, result, run, download, pending, source, baseCurrency,
    retry: () => setAttempt((value) => value + 1),
  };
}
