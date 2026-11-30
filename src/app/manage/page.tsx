import ManageConsole from "@/components/sites/campus-lost-found/ManageConsole";

export const metadata = {
  title: "Management Console | Fish Web",
  description: "Role-gated Fish Web (Lost & Found) operations, submissions inbox, verification, DPDP privacy controls, and audit ledger.",
};

export default function ManagePage() {
  return <ManageConsole />;
}
