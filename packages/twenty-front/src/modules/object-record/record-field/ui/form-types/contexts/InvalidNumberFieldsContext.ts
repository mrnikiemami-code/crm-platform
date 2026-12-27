import { createContext, useContext, useLayoutEffect } from 'react';

// Optional, owned by the form. Never share invalid inputs across roles.
export const InvalidNumberFieldsContext = createContext<Set<string> | null>(
  null,
);

export const useReportInvalidNumber = (
  instanceId: string,
  invalid: boolean,
) => {
  const invalidFields = useContext(InvalidNumberFieldsContext);

  useLayoutEffect(() => {
    if (!invalidFields || !invalid) {
      return;
    }

    invalidFields.add(instanceId);

    return () => {
      invalidFields.delete(instanceId);
    };
  }, [instanceId, invalidFields, invalid]);
};
