import { createContext, useContext } from 'react';

// Set by the /staff portal. Pages shared with the admin panel read it to drop what staff cannot use
// (search, notifications, converting to an order, deleting) and to show the Log out button.
const StaffModeContext = createContext(null);
export const StaffModeProvider = StaffModeContext.Provider;
export const useStaffMode = () => useContext(StaffModeContext);
