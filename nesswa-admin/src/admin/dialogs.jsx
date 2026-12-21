import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import ConfirmDialog from './ConfirmDialog';

// The dashboard's own confirm / alert boxes, in place of the browser's grey window.confirm and
// window.alert. Each call returns a promise, so a page reads them like the browser versions:
//
//   const dialog = useDialog();
//   if (!(await dialog.confirm({ title: 'Delete product?', message: '…', confirmLabel: 'Delete', danger: true }))) return;
//   await dialog.alert({ title: 'Not ready to publish', message: '…' });
const DialogContext = createContext(null);

export function DialogProvider({ children }) {
  const [current, setCurrent] = useState(null);
  const resolver = useRef(null);

  const open = useCallback((options) => new Promise((resolve) => {
    resolver.current?.(false); // a new box replaces one still open; that one counts as cancelled
    resolver.current = resolve;
    setCurrent(options);
  }), []);

  const finish = (answer) => {
    resolver.current?.(answer);
    resolver.current = null;
    setCurrent(null);
  };

  const api = useMemo(() => ({
    confirm: (o) => open({ confirmLabel: 'Confirm', cancelLabel: 'Cancel', ...o }),
    alert: (o) => open({ confirmLabel: 'OK', ...o, alert: true }),
  }), [open]);

  return (
    <DialogContext.Provider value={api}>
      {children}
      {current && (
        <ConfirmDialog
          title={current.title}
          message={current.message}
          confirmLabel={current.confirmLabel}
          cancelLabel={current.cancelLabel}
          danger={current.danger}
          hideCancel={current.alert}
          onTop={current.onTop}
          onConfirm={() => finish(true)}
          onCancel={() => finish(false)}
        />
      )}
    </DialogContext.Provider>
  );
}

export const useDialog = () => useContext(DialogContext);
