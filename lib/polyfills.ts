// `Array.prototype.toSorted` (ES2023) manque avant Chrome 110, Safari 16 et
// Firefox 115 ; ni Next ni TypeScript ne le comblent. Posé non énumérable, comme
// la méthode native, pour rester invisible à un `for…in` sur un tableau.
export function installToSorted(): void {
  if ("toSorted" in Array.prototype) return
  Object.defineProperty(Array.prototype, "toSorted", {
    configurable: true,
    writable: true,
    value: function toSorted<T>(
      this: T[],
      compareFn?: (a: T, b: T) => number,
    ): T[] {
      return [...this].sort(compareFn)
    },
  })
}
