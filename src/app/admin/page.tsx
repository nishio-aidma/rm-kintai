"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { attendanceRepository, MemberInfo, AccountRequest } from "@/lib/attendanceRepository";

import TabSummary from "./_components/TabSummary";
import TabRecords from "./_components/TabRecords";
import TabCsv from "./_components/TabCsv"; 
import TabMembers from "./_components/TabMembers";
import TabOrgChart from "./_components/TabOrgChart"; 
import TabSettings from "./_components/TabSettings";
import TabNotifications from "./_components/TabNotifications";
import EditModal from "./_components/EditModal";

interface AdminAttendanceRecord {
  id: string;
  userName: string;
  email: string;
  workDate: string;
  startTime: string;
  actualStartTime?: string;
  endTime: string;
  actualEndTime?: string;
  breakMinutes: number;
  workHours: number;
  submitted: boolean;
  verified?: boolean;
  leaderVerified?: boolean;
}

function splitCSVLine(line: string): string[] {
  const result: string[] = [];
  let current = "";
  let inQuotes = false;
  
  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (char === '"') {
      inQuotes = !inQuotes;
    } else if (char === ',' && !inQuotes) {
      result.push(current.trim().replace(/^"|"$/g, "").replace(/""/g, '"'));
      current = "";
    } else {
      current += char;
    }
  }
  result.push(current.trim().replace(/^"|"$/g, "").replace(/""/g, '"'));
  return result;
}

type AdminTabType = "summary" | "records" | "members" | "csv" | "org" | "settings" | "notifications";

export default function AdminPage() {
  const router = useRouter();
  const [isLoading, setIsLoading] = useState(true);
  const [adminEmail, setAdminEmail] = useState<string>("");
  
  const [userRole, setUserRole] = useState<"admin" | "owner">("admin");
  const [myDepartment, setMyDepartment] = useState<string>("");
  
  const [activeTab, setActiveTab] = useState<AdminTabType>("records");

  const [attendanceRecords, setAttendanceRecords] = useState<AdminAttendanceRecord[]>([]);
  const [members, setMembers] = useState<MemberInfo[]>([]);
  
  const [accountRequests, setAccountRequests] = useState<AccountRequest[]>([]);
  const [departmentMaster, setDepartmentMaster] = useState<string[]>([]);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const [selectedMonth, setSelectedMonth] = useState<string>(() => {
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    return `${year}-${month}`;
  });

  const [filterEmail, setFilterEmail] = useState<string>("all");
  const [memberSearchText, setMemberSearchText] = useState<string>("");
  const [isMemberDropdownOpen, setIsMemberDropdownOpen] = useState<boolean>(false);
  const [highlightedMemberIndex, setHighlightedMemberIndex] = useState<number>(-1);
  const memberFilterRef = useRef<HTMLDivElement>(null);

  const [statusFilter, setStatusFilter] = useState<"all" | "submitted" | "unsubmitted">("all");
  const [viewMode, setViewMode] = useState<"user" | "department">("user");
  const [filterDepartment, setFilterDepartment] = useState<string>("all");

  const [filterRecordDepartment, setFilterRecordDepartment] = useState<string>("all");

  const [showEditModal, setShowEditModal] = useState(false);
  const [editingRecord, setEditingRecord] = useState<AdminAttendanceRecord | null>(null);
  const [editDate, setEditDate] = useState("");
  const [editStart, setEditStart] = useState("");
  const [editEnd, setEditEnd] = useState("");

  const [editingDeptEmail, setEditingDeptEmail] = useState<string | null>(null);
  const [inputDeptText, setInputDeptText] = useState("");

  const [startDate, setStartDate] = useState<string>("");
  const [endDate, setEndDate] = useState<string>("");

  const [adminAllowedTabs, setAdminAllowedTabs] = useState<string[]>(["summary", "records", "org"]);

  const generateMonthOptions = () => {
    const options: { value: string; label: string }[] = [];
    const now = new Date();
    
    for (let i = -6; i <= 1; i++) {
      const d = new Date(now.getFullYear(), now.getMonth() + i, 1);
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, '0');
      options.push({ value: `${y}-${m}`, label: `${y}年${m}月` });
    }
    return options.reverse();
  };

  const handleLeaderVerifiedChange = (id: string, leaderVerified: boolean) => {
    setAttendanceRecords((prev) =>
      prev.map((record) => (record.id === id ? { ...record, leaderVerified } : record))
    );
  };

  const loadAllData = async () => {
    try {
      const [allRecords, allMembers, allRequests, settings, departments] = await Promise.all([
        attendanceRepository.getAllRecordsForAdmin(),
        attendanceRepository.getAllMembers(),
        attendanceRepository.getAccountRequests(),
        attendanceRepository.getDashboardSettings(),
        attendanceRepository.getCustomDepartments()
      ]);
      setAttendanceRecords(allRecords);
      setMembers(allMembers);
      setAccountRequests(allRequests);
      setDepartmentMaster(departments);

      if (settings && settings.adminAllowedTabs) {
        setAdminAllowedTabs(settings.adminAllowedTabs);
      }
    } catch (error) {
      console.error("データの読み込みに失敗しました:", error);
    }
  };

  useEffect(() => {
    const checkAdminAuth = async () => {
      const sessionStr = localStorage.getItem("session");
      const savedTab = sessionStorage.getItem("adminActiveTab") as AdminTabType | null;
      
      if (sessionStr) {
        try {
          const session = JSON.parse(sessionStr);
          const email = (session.email || "").trim().toLowerCase();
          setAdminEmail(email);

          if (email === "nishio@aidma-hd.jp") {
            setUserRole("owner");
            setActiveTab(savedTab || "summary");
          } else {
            const meta = await attendanceRepository.getMemberByEmail(email);
            if (meta && meta.isOwnerProxy) {
              setUserRole("owner");
              setActiveTab(savedTab || "summary");
            } else if (meta && meta.role === "admin") {
              setUserRole("admin");
              const deptStr = meta.department || "";
              setMyDepartment(deptStr);
              setFilterDepartment(deptStr);
              setFilterRecordDepartment(deptStr);
              setActiveTab(savedTab || "records");
            } else {
              router.push("/");
              return;
            }
          }

          await loadAllData();
        } catch (error) {
          console.error("管理者データの読み込みに失敗しました:", error);
          router.push("/login");
        } finally {
          setIsLoading(false);
        }
      } else {
        router.push("/login");
      }
    };

    checkAdminAuth();
  }, [router]);

  const handleTabChange = (tab: AdminTabType) => {
    setActiveTab(tab);
    sessionStorage.setItem("adminActiveTab", tab);
  };

  const getMemberMeta = (email: string) => {
    const cleanEmail = (email || "").trim().toLowerCase();
    const matched = members.find(m => 
      (m.email || "").trim().toLowerCase() === cleanEmail || 
      (m.loginEmail || "").trim().toLowerCase() === cleanEmail
    );

    return {
      id: matched ? matched.id : "",
      name: matched ? matched.name : (cleanEmail ? cleanEmail.split("@")[0] : "---"),
      managementNumber: matched ? matched.managementNumber : "---",
      hourlyRate: matched ? matched.hourlyRate : 0,
      department: matched ? matched.department : "未設定"
    };
  };

  const handleAddDepartment = async (name: string) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    if (departmentMaster.includes(trimmed)) {
      throw new Error("duplicate");
    }
    const previous = departmentMaster;
    const next = [...departmentMaster, trimmed];
    setDepartmentMaster(next);
    try {
      await attendanceRepository.saveCustomDepartments(next);
      setStatusMessage(`「${trimmed}」を所属チームに追加しました。`);
      setTimeout(() => setStatusMessage(null), 3000);
    } catch (error) {
      setDepartmentMaster(previous);
      setStatusMessage("⚠️ エラー：チームの追加に失敗しました。");
      setTimeout(() => setStatusMessage(null), 4000);
      throw error;
    }
  };

  const handleDeleteDepartment = async (name: string) => {
    const previousDepartments = departmentMaster;
    const previousMembers = members;
    const next = departmentMaster.filter((department) => department !== name);
    setDepartmentMaster(next);
    setMembers((prev) => prev.map((member) => ({
      ...member,
      department: member.department === name ? "" : member.department,
      leadingTeams: (member.leadingTeams || []).filter((team) => team !== name)
    })));
    if (filterDepartment === name) setFilterDepartment("all");
    if (filterRecordDepartment === name) setFilterRecordDepartment("all");
    try {
      await attendanceRepository.saveCustomDepartments(next);
      await attendanceRepository.clearDepartmentAssignments(name);
      setStatusMessage(`「${name}」を削除し、所属の選択肢から外しました。`);
      setTimeout(() => setStatusMessage(null), 3000);
    } catch (error) {
      setDepartmentMaster(previousDepartments);
      setMembers(previousMembers);
      setStatusMessage("⚠️ エラー：チームの削除に失敗しました。");
      setTimeout(() => setStatusMessage(null), 4000);
      throw error;
    }
  };

  const departmentsForSelect = departmentMaster.filter((department) => {
    if (userRole === "owner") return true;
    return department === myDepartment;
  });

  const handleSaveDepartment = async (email: string, selectedDept: string) => {
    try {
      setStatusMessage("所属チーム情報を更新中...");
      const cleanEmail = email.trim().toLowerCase();
      const targetMember = members.find(m => m.email.trim().toLowerCase() === cleanEmail);
      const currentLoginEmail = targetMember?.loginEmail || "";

      await attendanceRepository.updateMemberFields(cleanEmail, selectedDept, currentLoginEmail);
      
      setEditingDeptEmail(null);
      setStatusMessage("所属チームを正常に更新しました！");
      setTimeout(() => setStatusMessage(null), 3000);
      await loadAllData();
    } catch (error) {
      setStatusMessage("⚠️ エラー：チーム名の更新に失敗しました。");
      setTimeout(() => setStatusMessage(null), 4000);
    }
  };

  const handleExportRewardCSV = () => {
    if (userRole !== "owner") return;

    const [year, month] = selectedMonth.split("-").map(Number);
    const startDateStr = `${year}/${String(month).padStart(2, '0')}/01`;
    const lastDay = new Date(year, month, 0).getDate();
    const endDateStr = `${year}/${String(month).padStart(2, '0')}/${String(lastDay).padStart(2, '0')}`;

    const monthFiltered = attendanceRecords.filter(r => r.workDate.startsWith(selectedMonth));
    const summaryMap: { [email: string]: { hours: number; days: Set<string> } } = {};
    
    monthFiltered.forEach(r => {
      const cleanEmail = (r.email || "").trim().toLowerCase();
      if (!summaryMap[cleanEmail]) summaryMap[cleanEmail] = { hours: 0, days: new Set() };
      summaryMap[cleanEmail].hours += r.workHours || 0;
      summaryMap[cleanEmail].days.add(r.workDate);
    });

    const line1 = ["報酬"];
    const line2 = ["開始", startDateStr, "終了", endDateStr];
    const headers = ["No", "所属", "区分", "ID", "管理番号", "氏名", "報酬額（税抜）", "出勤日数", "時間単価（税抜）", "勤務時間", "時間単価制（税抜）", "単価制（税抜）", "対応案件数", "案件報酬（税抜）", "インセンティブ（税抜）", "備考"];

    let noCounter = 1;
    const rows = Object.keys(summaryMap).map(email => {
      const meta = getMemberMeta(email);
      const data = summaryMap[email];
      const roundedHours = Math.round(data.hours * 100) / 100;
      const totalReward = Math.round(roundedHours * meta.hourlyRate);
      
      return [noCounter++, `"RM"`, `"パートナー"`, `"${meta.id}"`, `"${meta.managementNumber}"`, `"${meta.name}"`, totalReward, data.days.size, meta.hourlyRate, roundedHours, totalReward, 0, 0, 0, 0, `"${meta.department}"`].join(",");
    });

    const csvContent = "\uFEFF" + [line1.join(","), line2.join(","), headers.join(","), ...rows].join("\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `報酬計算書_${selectedMonth}.csv`;
    link.click();
  };

  const handleOpenEditModal = (record: AdminAttendanceRecord) => {
    setEditingRecord(record);
    setEditDate(record.workDate);
    setEditStart(record.startTime);
    setEditEnd(record.endTime === "---" ? "" : record.endTime);
    setShowEditModal(true);
  };

  const handleSaveEdit = async () => {
    if (!editingRecord) return;
    try {
      await attendanceRepository.updateRecordByAdmin(editingRecord.id, { workDate: editDate, startTime: editStart, endTime: editEnd, breakMinutes: 0 });
      setShowEditModal(false);
      setStatusMessage("打刻データを修正・再計算しました。");
      setTimeout(() => setStatusMessage(null), 3000);
      await loadAllData();
    } catch (error: any) {
      setStatusMessage(error.message || "⚠️ エラー：データの修正に失敗しました。");
      setTimeout(() => setStatusMessage(null), 4000);
    }
  };

  const handleDeleteRecord = async (id: string) => {
    try {
      await attendanceRepository.deleteRecord(id);
      setStatusMessage("打刻データを削除しました。");
      setTimeout(() => setStatusMessage(null), 3000);
      await loadAllData();
    } catch (error) {
      setStatusMessage("⚠️ エラー：データの削除に失敗しました。");
      setTimeout(() => setStatusMessage(null), 4000);
    }
  };

  const handleCSVUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (userRole !== "owner") return;
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async (event) => {
      const text = event.target?.result as string;
      if (!text) return;
      try {
        const lines = text.split(/\r?\n/);
        let firstLine = lines[0] || "";
        
        const testHeaders = splitCSVLine(firstLine);
        if (!testHeaders.some(h => h.includes("管理番号"))) {
          const sjisReader = new FileReader();
          sjisReader.onload = (ev) => processCSVLines(ev.target?.result as string);
          sjisReader.readAsText(file, "Shift_JIS");
        } else {
          processCSVLines(text);
        }
      } catch (error) {
        setStatusMessage("⚠️ エラー：インポート中にエラーが発生しました。");
        setTimeout(() => setStatusMessage(null), 4000);
      }
    };
    reader.readAsText(file, "UTF-8");
  };

  const processCSVLines = async (text: string) => {
    const lines = text.split(/\r?\n/);
    const headers = splitCSVLine(lines[0] || "");
    
    const idxId = headers.findIndex(h => h === "ID" || h.includes("ID"));
    const idxNo = headers.findIndex(h => h === "管理番号" || h.includes("管理番号"));
    const idxLastName = headers.findIndex(h => h === "苗字" || h.includes("苗字"));
    const idxLastNameKana = headers.findIndex(h => h === "苗字カナ" || h.includes("苗字カナ"));
    const idxFirstName = headers.findIndex(h => h === "名前" || h.includes("名前"));
    const idxFirstNameKana = headers.findIndex(h => h === "名前カナ" || h.includes("名前カナ"));
    const idxEmail = headers.findIndex(h => h === "メール" || h.includes("メール"));
    
    let idxRate = headers.findIndex(h => h.includes("時給") || h.includes("単価") || h.includes("報酬"));
    if (idxRate === -1) {
      idxRate = 27;
    }

    const idxMedia = headers.findIndex(h => h === "求人媒体" || h.includes("求人媒体"));
    const idxCreatedAt = headers.findIndex(h => h === "作成日時" || h.includes("作成日時"));

    if (idxEmail === -1 || idxLastName === -1 || idxFirstName === -1) {
      setStatusMessage("⚠️ エラー：CSVファイル内に必須列（メール・苗字・名前）が見つかりません。");
      setTimeout(() => setStatusMessage(null), 5000);
      return;
    }

    const parsedList: Omit<MemberInfo, "department" | "loginEmail" | "role" | "isOwnerProxy">[] = [];
    for (let i = 1; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line) continue;
      
      const columns = splitCSVLine(line);
      const email = columns[idxEmail];
      if (!email || !email.includes("@")) continue;

      const rawRateStr = idxRate < columns.length ? columns[idxRate] : "0";
      // 👑 【修正】全角数字範囲の正規表現を [０-９] へ正しく変更
      const normalizedStr = rawRateStr.replace(/[０-９]/g, (s) => String.fromCharCode(s.charCodeAt(0) - 0xfee0));
      const cleanRateNum = Number(normalizedStr.replace(/[^0-9.]/g, "")) || 0;

      parsedList.push({ 
        id: columns[idxId] || "",
        managementNumber: columns[idxNo] || "---", 
        lastName: columns[idxLastName] || "",
        lastNameKana: columns[idxLastNameKana] || "",
        firstName: columns[idxFirstName] || "",
        firstNameKana: columns[idxFirstNameKana] || "",
        email: email.trim().toLowerCase(), 
        hourlyRate: cleanRateNum,
        media: columns[idxMedia] || "",
        createdAtStr: columns[idxCreatedAt] || "",
        name: `${columns[idxLastName] || ""} ${columns[idxFirstName] || ""}`.trim()
      });
    }

    setStatusMessage("指定データをFirestoreに同期中...");
    const count = await attendanceRepository.saveImportedMembers(parsedList);
    
    setStatusMessage(`アサインシステムCSVから全 ${count} 名を同期しました！`);
    setTimeout(() => setStatusMessage(null), 4000);
    await loadAllData();
  };

  const filteredMembers = members.filter(m => {
    if (userRole === "owner") return true;
    return m.department === myDepartment;
  });

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (memberFilterRef.current && !memberFilterRef.current.contains(event.target as Node)) {
        setIsMemberDropdownOpen(false);
        setHighlightedMemberIndex(-1);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const baseMembersForFilter = filterRecordDepartment === "all"
    ? filteredMembers
    : filteredMembers.filter(m => m.department === filterRecordDepartment);

  const selectedMemberObj = filterEmail === "all"
    ? null
    : filteredMembers.find(m => m.email.trim().toLowerCase() === filterEmail.trim().toLowerCase()) || null;

  const selectedMemberLabel = selectedMemberObj ? `${selectedMemberObj.name} (${selectedMemberObj.email})` : "";
  const normalizedMemberQuery = memberSearchText.trim().toLowerCase();
  const isShowingSelectedLabel = selectedMemberObj !== null && memberSearchText === selectedMemberLabel;

  const memberSuggestions = (!normalizedMemberQuery || isShowingSelectedLabel)
    ? baseMembersForFilter
    : baseMembersForFilter.filter(m => {
        const nameMatch = (m.name || "").toLowerCase().includes(normalizedMemberQuery);
        const emailMatch = (m.email || "").toLowerCase().includes(normalizedMemberQuery);
        const mgmtMatch = (m.managementNumber || "").toLowerCase().includes(normalizedMemberQuery);
        return nameMatch || emailMatch || mgmtMatch;
      });

  const handleSelectMemberFilter = (email: string, label: string) => {
    setFilterEmail(email);
    setMemberSearchText(email === "all" ? "" : label);
    setIsMemberDropdownOpen(false);
    setHighlightedMemberIndex(-1);
  };

  const filteredAttendanceRecords = attendanceRecords.filter(rec => {
    if (userRole === "owner") return true;
    const meta = getMemberMeta(rec.email);
    return meta.department === myDepartment;
  });

  const displayedRecords = filteredAttendanceRecords.filter(r => {
    const matchesMonth = r.workDate.startsWith(selectedMonth);
    if (!matchesMonth) return false;

    if (filterRecordDepartment !== "all") {
      const meta = getMemberMeta(r.email);
      if (meta.department !== filterRecordDepartment) return false;
    }

    const matchesEmail = filterEmail === "all" ? true : r.email.trim().toLowerCase() === filterEmail.trim().toLowerCase();
    if (!matchesEmail) return false;

    if (startDate && r.workDate < startDate) return false;
    if (endDate && r.workDate > endDate) return false;

    return true;
  }).sort((a, b) => {
    const isWorkingA = !a.endTime || a.endTime === "" || a.endTime === "---";
    const isWorkingB = !b.endTime || b.endTime === "" || b.endTime === "---";

    if (isWorkingA && !isWorkingB) return -1;
    if (!isWorkingA && isWorkingB) return 1;

    if (b.workDate !== a.workDate) {
      return b.workDate.localeCompare(a.workDate);
    }

    const timeA = a.startTime || "";
    const timeB = b.startTime || "";
    if (timeA !== timeB) return timeB.localeCompare(timeA);
    return a.id.localeCompare(b.id);
  });

  const selectableDepartments = userRole === "owner" || departmentsForSelect.length > 0 || !myDepartment
    ? departmentsForSelect
    : [myDepartment];

  if (isLoading) {
    return <div className="min-h-screen bg-gray-50 flex items-center justify-center font-bold text-gray-400">管理者認証中...</div>;
  }

  return (
    <div className="min-h-screen bg-gray-50 text-gray-800 font-sans text-sm">
      <header className="bg-white border-b border-gray-100 px-6 py-4 flex items-center justify-between shadow-sm">
        <div className="flex items-center space-x-6">
          <div className="flex items-center space-x-3">
            <span className={`text-xs px-2.5 py-1 rounded-full font-medium ${userRole === "owner" ? "bg-gray-800 text-white" : "bg-purple-600 text-white"}`}>
              {userRole === "owner" ? "オーナーパネル" : `チーム管理者パネル (${myDepartment || "未設定"})`}
            </span>
          </div>

          <div className="flex space-x-2 border-l border-gray-200 pl-6 text-sm font-bold">
            {(userRole === "owner" || (userRole === "admin" && adminAllowedTabs.includes("summary"))) && (
              <button onClick={() => handleTabChange("summary")} className={`px-3 py-1.5 rounded-xl transition-all ${activeTab === "summary" ? "bg-emerald-50 text-emerald-600 font-extrabold" : "border-transparent text-gray-400 hover:text-gray-600 hover:bg-gray-50"}`}>
                稼働実績
              </button>
            )}
            {(userRole === "owner" || (userRole === "admin" && adminAllowedTabs.includes("records"))) && (
              <button onClick={() => handleTabChange("records")} className={`px-3 py-1.5 rounded-xl transition-all ${activeTab === "records" ? "bg-emerald-50 text-emerald-600 font-extrabold" : "border-transparent text-gray-400 hover:text-gray-600 hover:bg-gray-50"}`}>
                稼働記録
              </button>
            )}
            {(userRole === "owner" || (userRole === "admin" && adminAllowedTabs.includes("members"))) && (
              <button onClick={() => handleTabChange("members")} className={`px-3 py-1.5 rounded-xl transition-all ${activeTab === "members" ? "bg-emerald-50 text-emerald-600 font-extrabold" : "border-transparent text-gray-400 hover:text-gray-600 hover:bg-gray-50"}`}>
                所属チーム登録
              </button>
            )}
            {(userRole === "owner" || (userRole === "admin" && adminAllowedTabs.includes("org"))) && (
              <button onClick={() => handleTabChange("org")} className={`px-3 py-1.5 rounded-xl transition-all ${activeTab === "org" ? "bg-emerald-50 text-emerald-600 font-extrabold" : "border-transparent text-gray-400 hover:text-gray-600 hover:bg-gray-50"}`}>
                組織図
              </button>
            )}
            {userRole === "owner" && (
              <button onClick={() => handleTabChange("csv")} className={`px-3 py-1.5 rounded-xl transition-all ${activeTab === "csv" ? "bg-emerald-50 text-emerald-600 font-extrabold" : "border-transparent text-gray-400 hover:text-gray-600 hover:bg-gray-50"}`}>
                CSVインポート
              </button>
            )}
            {userRole === "owner" && (
              <button onClick={() => handleTabChange("settings")} className={`px-3 py-1.5 rounded-xl transition-all ${activeTab === "settings" ? "bg-emerald-50 text-emerald-600 font-extrabold" : "border-transparent text-gray-400 hover:text-gray-600 hover:bg-gray-50"}`}>
                オーナー設定
              </button>
            )}
            {userRole === "owner" && (
              <button onClick={() => handleTabChange("notifications")} className={`px-3 py-1.5 rounded-xl transition-all ${activeTab === "notifications" ? "bg-emerald-50 text-emerald-600 font-extrabold" : "border-transparent text-gray-400 hover:text-gray-600 hover:bg-gray-50"}`}>
                通知設定
              </button>
            )}
          </div>
        </div>

        <button onClick={() => router.push("/")} className="text-sm text-emerald-600 hover:text-emerald-700 font-medium transition-colors">
          ← 自分の打刻画面に戻る
        </button>
      </header>

      <main className={`${activeTab === "org" ? "max-w-[100%] px-6" : "max-w-6xl mx-auto px-4"} py-4 space-y-4`}>
        {statusMessage && (
          <div className="fixed top-16 left-1/2 z-[80] -translate-x-1/2 max-w-lg bg-emerald-50 text-emerald-800 border border-emerald-100 px-4 py-2.5 rounded-xl font-medium shadow-sm pointer-events-none">
            {statusMessage}
          </div>
        )}

        {(activeTab === "summary" || activeTab === "records") && (
          <div className="bg-white p-3 rounded-xl shadow-sm border border-gray-100 flex items-center justify-between">
            <div className="flex items-center flex-wrap gap-y-2 gap-x-4">
              <div className="flex items-center space-x-1.5">
                <span className="font-bold text-gray-400 text-xs">対象月:</span>
                <select value={selectedMonth} onChange={(e) => setSelectedMonth(e.target.value)} className="bg-gray-50 border border-gray-200 px-2.5 py-1 rounded-lg font-bold text-gray-700 focus:outline-none cursor-pointer text-xs h-8 w-[105px] shadow-sm">
                  {generateMonthOptions().map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              {activeTab === "summary" && (userRole === "owner" || userRole === "admin") && (
                <>
                  <div className="bg-gray-100 p-0.5 rounded-xl inline-flex border border-gray-200 shadow-inner border-l ml-2">
                    <button onClick={() => setViewMode("user")} className={`px-3 py-1 rounded-lg font-bold text-xs transition-all ${viewMode === "user" ? "bg-white text-gray-800 shadow-sm font-extrabold" : "text-gray-400 hover:text-gray-600"}`}>👤 user別</button>
                    <button onClick={() => setViewMode("department")} className={`px-3 py-1 rounded-lg font-bold text-xs transition-all ${viewMode === "department" ? "bg-white text-gray-800 shadow-sm font-extrabold" : "text-gray-400 hover:text-gray-600"}`}>🏢 所属別</button>
                  </div>

                  {viewMode === "user" && (
                    <div className="flex items-center flex-wrap gap-x-4 gap-y-2 border-l border-gray-200 pl-4 animate-fadeIn">
                      <div className="flex items-center space-x-1.5">
                        <span className="font-bold text-gray-400 text-[11px]">提出状態:</span>
                        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as any)} className="bg-gray-50 border border-gray-200 px-2.5 py-1 rounded-lg font-bold text-gray-700 focus:outline-none cursor-pointer text-xs h-8 shadow-sm">
                          <option value="all">すべて表示</option>
                          <option value="submitted">☑️ 提出済みのみ</option>
                          <option value="unsubmitted">⏳ 未提出のみ</option>
                        </select>
                      </div>

                      <div className="flex items-center space-x-1.5">
                        <span className="font-bold text-gray-400 text-[11px]">チーム絞り込み:</span>
                        <select value={filterDepartment} onChange={(e) => setFilterDepartment(e.target.value)} className="bg-gray-50 border border-gray-200 px-2.5 py-1 rounded-lg font-bold text-gray-700 focus:outline-none cursor-pointer text-xs h-8 shadow-sm">
                          {userRole === "owner" && <option value="all">すべてのチームを表示</option>}
                          {selectableDepartments.map(dept => (
                            <option key={dept} value={dept}>{dept}</option>
                          ))}
                        </select>
                      </div>
                    </div>
                  )}
                </>
              )}

              {activeTab === "records" && (
                <>
                  <div className="flex items-center space-x-1.5">
                    <span className="font-bold text-gray-400 text-xs">チームフィルター:</span>
                    <select value={filterRecordDepartment} onChange={(e) => setFilterRecordDepartment(e.target.value)} className="bg-gray-50 border border-gray-200 px-2.5 py-1 rounded-lg font-bold text-gray-700 focus:outline-none cursor-pointer text-xs h-8 w-[142px] shadow-sm">
                      {userRole === "owner" && <option value="all">すべてのチームを表示</option>}
                      {selectableDepartments.map(dept => (
                        <option key={dept} value={dept}>{dept}</option>
                      ))}
                    </select>
                  </div>

                  <div className="flex items-center space-x-1.5">
                    <span className="font-bold text-gray-400 text-xs">人フィルター:</span>
                    <div ref={memberFilterRef} className="relative w-[321px]">
                      <input
                        type="text"
                        value={memberSearchText}
                        onFocus={() => setIsMemberDropdownOpen(true)}
                        onChange={(e) => {
                          const val = e.target.value;
                          setMemberSearchText(val);
                          setIsMemberDropdownOpen(true);
                          setHighlightedMemberIndex(-1);
                          if (filterEmail !== "all") {
                            setFilterEmail("all");
                          }
                        }}
                        onKeyDown={(e) => {
                          if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                          if (!isMemberDropdownOpen) {
                            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                              setIsMemberDropdownOpen(true);
                            }
                            return;
                          }
                          if (e.key === "ArrowDown") {
                            e.preventDefault();
                            setHighlightedMemberIndex((prev) =>
                              memberSuggestions.length === 0 ? -1 : (prev + 1) % memberSuggestions.length
                            );
                          } else if (e.key === "ArrowUp") {
                            e.preventDefault();
                            setHighlightedMemberIndex((prev) =>
                              memberSuggestions.length === 0 ? -1 : prev <= 0 ? memberSuggestions.length - 1 : prev - 1
                            );
                          } else if (e.key === "Enter") {
                            e.preventDefault();
                            const target =
                              highlightedMemberIndex >= 0
                                ? memberSuggestions[highlightedMemberIndex]
                                : memberSuggestions[0];
                            if (target) {
                              handleSelectMemberFilter(target.email, `${target.name} (${target.email})`);
                            }
                          } else if (e.key === "Escape") {
                            setIsMemberDropdownOpen(false);
                            setHighlightedMemberIndex(-1);
                          }
                        }}
                        placeholder="全員を表示（氏名・メールで検索）"
                        className="w-full bg-gray-50 border border-gray-200 pl-2.5 pr-7 py-1 rounded-lg font-bold text-gray-700 placeholder:text-gray-400 placeholder:font-medium focus:outline-none focus:border-emerald-400 focus:bg-white text-xs h-8 shadow-sm transition-colors"
                      />
                      {(memberSearchText || filterEmail !== "all") && (
                        <button
                          type="button"
                          onClick={() => handleSelectMemberFilter("all", "")}
                          className="absolute right-1.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 p-0.5 rounded cursor-pointer"
                          title="クリア（全員を表示）"
                        >
                          ✕
                        </button>
                      )}
                      {isMemberDropdownOpen && (
                        <div className="absolute left-0 right-0 top-full mt-1 bg-white border border-gray-200 rounded-xl shadow-lg z-50 max-h-60 overflow-y-auto py-1">
                          <button
                            type="button"
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => handleSelectMemberFilter("all", "")}
                            className={`w-full text-left px-3 py-1.5 text-xs font-bold transition-colors cursor-pointer ${
                              filterEmail === "all" && !normalizedMemberQuery
                                ? "bg-emerald-50 text-emerald-700"
                                : "text-gray-600 hover:bg-gray-50"
                            }`}
                          >
                            全員を表示
                          </button>
                          {memberSuggestions.length === 0 ? (
                            <div className="px-3 py-2 text-[11px] text-gray-400 text-center">
                              該当するメンバーが見つかりません
                            </div>
                          ) : (
                            memberSuggestions.map((m, idx) => {
                              const isSelected = filterEmail.trim().toLowerCase() === m.email.trim().toLowerCase();
                              const isHighlighted = idx === highlightedMemberIndex;
                              return (
                                <button
                                  key={m.email}
                                  type="button"
                                  onMouseDown={(e) => e.preventDefault()}
                                  onMouseEnter={() => setHighlightedMemberIndex(idx)}
                                  onClick={() => handleSelectMemberFilter(m.email, `${m.name} (${m.email})`)}
                                  className={`w-full text-left px-3 py-1.5 text-xs transition-colors cursor-pointer flex items-center justify-between gap-2 ${
                                    isHighlighted
                                      ? "bg-emerald-50 text-emerald-800"
                                      : isSelected
                                      ? "bg-emerald-50/60 text-emerald-700"
                                      : "text-gray-700 hover:bg-gray-50"
                                  }`}
                                >
                                  <span className="font-bold truncate">{m.name}</span>
                                  <span className="text-[10px] text-gray-400 truncate">{m.email}</span>
                                </button>
                              );
                            })
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center space-x-2 border-l border-gray-200 pl-4 animate-fadeIn text-xs font-bold">
                    <span className="text-gray-400">日付指定:</span>
                    <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="bg-gray-50 border border-gray-200 px-2 py-1 rounded-lg text-gray-700 focus:outline-none cursor-pointer h-8 shadow-sm font-semibold" />
                    <span className="text-gray-400">〜</span>
                    <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="bg-gray-50 border border-gray-200 px-2 py-1 rounded-lg text-gray-700 focus:outline-none cursor-pointer h-8 shadow-sm font-semibold" />
                    {(startDate || endDate) && (
                      <button onClick={() => { setStartDate(""); setEndDate(""); }} className="text-[11px] bg-gray-200 text-gray-600 hover:bg-gray-300 font-bold px-2 py-1 rounded-md transition-all ml-1">クリア</button>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        )}

        {activeTab === "summary" && (userRole === "owner" || userRole === "admin") && (
          <TabSummary 
            attendanceRecords={filteredAttendanceRecords} 
            members={filteredMembers} 
            selectedMonth={selectedMonth} 
            statusFilter={statusFilter}
            viewMode={viewMode}
            filterDepartment={filterDepartment}
            getMemberMeta={getMemberMeta} 
            handleExportRewardCSV={handleExportRewardCSV} 
          />
        )}
        
        {activeTab === "records" && (
          <TabRecords 
            displayedRecords={displayedRecords} 
            getMemberMeta={getMemberMeta} 
            handleOpenEditModal={handleOpenEditModal} 
            handleDeleteRecord={handleDeleteRecord} 
            members={filteredMembers}
            loadAllData={loadAllData}
            onLeaderVerifiedChange={handleLeaderVerifiedChange}
            setStatusMessage={setStatusMessage}
          />
        )}
        
        {activeTab === "members" && (userRole === "owner" || (userRole === "admin" && adminAllowedTabs.includes("members"))) && (
          <TabMembers 
            members={filteredMembers} 
            attendanceRecords={attendanceRecords}
            getMemberMeta={getMemberMeta}
            editingDeptEmail={editingDeptEmail} 
            setEditingDeptEmail={setEditingDeptEmail} 
            inputDeptText={inputDeptText} 
            setInputDeptText={setInputDeptText} 
            handleSaveDepartment={handleSaveDepartment}
            accountRequests={userRole === "owner" ? accountRequests : []}
            myRole={userRole}
            departmentMaster={departmentMaster}
            onAddDepartment={handleAddDepartment}
            onDeleteDepartment={handleDeleteDepartment}
          />
        )}

        {activeTab === "org" && (userRole === "owner" || (userRole === "admin" && adminAllowedTabs.includes("org"))) && (
          <TabOrgChart 
            members={filteredMembers}
            uniqueDepartments={departmentMaster}
          />
        )}

        {userRole === "owner" && activeTab === "csv" && (
          <TabCsv handleCSVUpload={handleCSVUpload} members={members} />
        )}

        {userRole === "owner" && activeTab === "settings" && (
          <TabSettings setStatusMessage={setStatusMessage} loadAllParentData={loadAllData} />
        )}

        {userRole === "owner" && activeTab === "notifications" && (
          <TabNotifications 
            setStatusMessage={setStatusMessage} 
          />
        )}
      </main>

      {showEditModal && editingRecord && (
        <EditModal 
          editingRecord={editingRecord} 
          editDate={editDate} 
          setEditDate={setEditDate} 
          editStart={editStart} 
          setEditStart={setEditStart} 
          editEnd={editEnd} 
          setEditEnd={setEditEnd} 
          setShowEditModal={setShowEditModal} 
          handleSaveEdit={handleSaveEdit} 
          getMemberMeta={getMemberMeta} 
        />
      )}
    </div>
  );
}