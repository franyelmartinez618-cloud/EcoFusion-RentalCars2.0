export function getCaliforniaToday() {
    const parts = new Intl.DateTimeFormat("en-US", {
        timeZone: "America/Los_Angeles",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
    }).formatToParts(new Date());
    const part = (type) => parts.find((item) => item.type === type)?.value || "";
    return `${part("year")}-${part("month")}-${part("day")}`;
}

export function calculateAgeOnDate(dateOfBirth, referenceDate) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(dateOfBirth || "")) || !/^\d{4}-\d{2}-\d{2}$/.test(String(referenceDate || ""))) {
        return null;
    }
    const [birthYear, birthMonth, birthDay] = dateOfBirth.split("-").map(Number);
    const [year, month, day] = referenceDate.split("-").map(Number);
    let age = year - birthYear;
    if (month < birthMonth || (month === birthMonth && day < birthDay)) age -= 1;
    return age;
}
