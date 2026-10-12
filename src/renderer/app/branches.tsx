import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type { Branch } from "../../shared/control.types";
import { getBridge } from "./bridge";
import { useIdentity } from "./identity";

interface BranchState {
  branches: Branch[];
  selectedBranchId: string | null;
  setSelectedBranchId: (id: string | null) => void;
  loading: boolean;
  allBranches: boolean;
}
const Context = createContext<BranchState>({
  branches: [],
  selectedBranchId: null,
  setSelectedBranchId: () => undefined,
  loading: false,
  allBranches: false,
});
export function BranchProvider({ children }: { children: ReactNode }) {
  const { activeMembership } = useIdentity(),
    [branches, setBranches] = useState<Branch[]>([]),
    [selected, setSelected] = useState<string | null>(null),
    [loading, setLoading] = useState(false),
    [allBranches, setAllBranches] = useState(false);
  const organizationId = activeMembership?.id ?? null;
  useEffect(() => {
    let current = true;
    setBranches([]);
    setSelected(null);
    setAllBranches(false);
    if (
      !organizationId ||
      !activeMembership?.permissions.includes("branches.view")
    )
      return;
    const bridge = getBridge();
    if (!bridge?.controls) return;
    setLoading(true);
    void bridge.controls.branches
      .list()
      .then((result) => {
        if (!current) return;
        if (result.ok) {
          const active = result.data.branches.filter(
            (branch) => branch.isActive,
          );
          setBranches(active);
          setAllBranches(result.data.allBranches);
          setSelected(active.length === 1 ? active[0]!.id : null);
        }
      })
      .finally(() => {
        if (current) setLoading(false);
      });
    return () => {
      current = false;
    };
  }, [organizationId, activeMembership]);
  const value = useMemo(
    () => ({
      branches,
      selectedBranchId: selected,
      setSelectedBranchId: setSelected,
      loading,
      allBranches,
    }),
    [branches, selected, loading, allBranches],
  );
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
export const useBranches = () => useContext(Context);
