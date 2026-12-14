export function ParentDisplayNameField({ value, onChange }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-bold">Set display name</span>
      <input
        type="text"
        name="displayName"
        autoComplete="nickname"
        autoCapitalize="words"
        value={value}
        onChange={onChange}
        required
        minLength={2}
        maxLength={80}
        placeholder="Your name"
        aria-describedby="parent-name-hint"
        className="min-h-12 w-full rounded-lg border border-[#b9c9c2] bg-white px-4 py-3 text-base text-[#101828] focus:border-[#047857] focus:ring-2 focus:ring-[#bbf7d0]"
      />
      <span id="parent-name-hint" className="mt-1 block text-sm text-[#4b5f55]">Choose a name your team will recognise.</span>
    </label>
  )
}
