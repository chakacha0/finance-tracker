import { useEffect, useRef, useState } from "react";
import { NavLink } from "react-router-dom";

const POSITION_KEY = "monetka-menu-position";
const DRAG_THRESHOLD = 7;

function readPosition() {
  try {
    const position = JSON.parse(localStorage.getItem(POSITION_KEY));
    if ([position?.x, position?.y].every((value) => Number.isFinite(value) && value >= 0 && value <= 1)) {
      return position;
    }
  } catch {
    // Use the default position when storage is unavailable.
  }
  return { x: 1, y: 1 };
}

function positionRatio(offset, travel) {
  return travel > 0 ? Math.max(0, Math.min(1, offset / travel)) : 0;
}

export default function MobileMenu({ nav, user, logout }) {
  const [position, setPosition] = useState(readPosition);
  const [dragging, setDragging] = useState(false);
  const area = useRef(null);
  const dialog = useRef(null);
  const gesture = useRef(null);
  const backdropPointer = useRef(null);

  useEffect(() => {
    const mobile = window.matchMedia("(max-width: 800px)");
    function handleResize(event) {
      if (!event.matches) dialog.current?.close();
    }
    mobile.addEventListener("change", handleResize);
    return () => mobile.removeEventListener("change", handleResize);
  }, []);

  function startDrag(event) {
    if (!event.isPrimary || event.button !== 0) return;
    const button = event.currentTarget.getBoundingClientRect();
    gesture.current = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      grabX: event.clientX - button.left,
      grabY: event.clientY - button.top,
      width: button.width,
      height: button.height,
      position: null,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function moveDrag(event) {
    const start = gesture.current;
    if (start?.id !== event.pointerId) return;
    if (!start.position) {
      if (Math.hypot(event.clientX - start.x, event.clientY - start.y) < DRAG_THRESHOLD) return;
      setDragging(true);
    }

    const bounds = area.current.getBoundingClientRect();
    start.position = {
      x: positionRatio(event.clientX - bounds.left - start.grabX, bounds.width - start.width),
      y: positionRatio(event.clientY - bounds.top - start.grabY, bounds.height - start.height),
    };
    setPosition(start.position);
  }

  function finishDrag(event) {
    const start = gesture.current;
    if (start?.id !== event.pointerId) return;
    gesture.current = null;
    if (!start.position) {
      if (event.type === "pointerup") dialog.current.showModal();
      return;
    }
    setDragging(false);
    try {
      localStorage.setItem(POSITION_KEY, JSON.stringify(start.position));
    } catch {
      // The button stays at its current position for this session.
    }
  }

  function closeMenu() {
    dialog.current.close();
  }

  return (
    <>
      <div className="mobile-menu-area" ref={area} style={{ "--menu-x": position.x, "--menu-y": position.y }}>
        <button
          className="mobile-menu-trigger"
          type="button"
          aria-label="Открыть меню"
          aria-haspopup="dialog"
          aria-controls="mobile-menu"
          data-dragging={dragging}
          onPointerDown={startDrag}
          onPointerMove={moveDrag}
          onPointerUp={finishDrag}
          onPointerCancel={finishDrag}
          onLostPointerCapture={finishDrag}
          onClick={(event) => {
            if (event.detail === 0 && !dialog.current.open) dialog.current.showModal();
          }}
        >
          <span className="mobile-menu-icon" aria-hidden="true" />
        </button>
      </div>

      <dialog
        id="mobile-menu"
        className="mobile-menu"
        ref={dialog}
        aria-labelledby="mobile-menu-title"
        onPointerDown={(event) => {
          backdropPointer.current = event.target === event.currentTarget ? event.pointerId : null;
        }}
        onPointerUp={(event) => {
          if (backdropPointer.current === event.pointerId && event.target === event.currentTarget) closeMenu();
          backdropPointer.current = null;
        }}
        onPointerCancel={() => {
          backdropPointer.current = null;
        }}
      >
        <div className="mobile-menu-panel">
          <div className="mobile-menu-heading">
            <h2 id="mobile-menu-title">Меню</h2>
            <button type="button" className="mobile-menu-close" aria-label="Закрыть меню" onClick={closeMenu}>
              <span aria-hidden="true">×</span>
            </button>
          </div>
          <nav className="mobile-menu-links" aria-label="Разделы">
            {nav.map(({ to, label, end }) => (
              <NavLink key={to} to={to} end={end} onClick={closeMenu}>
                {label}
              </NavLink>
            ))}
            {user.role !== "admin" && <NavLink to="/profile" onClick={closeMenu}>Профиль</NavLink>}
          </nav>
          <div className="mobile-menu-account">
            <span>{user.email}</span>
            <button type="button" className="app-logout" onClick={() => { closeMenu(); logout(); }}>
              Выйти
            </button>
          </div>
        </div>
      </dialog>
    </>
  );
}
