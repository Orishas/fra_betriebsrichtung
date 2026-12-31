function airfield(west, changed) {
  const bearing = west ? 180 : 0;
  return `<svg class="airfield" aria-hidden="true" viewBox="0 0 196 150" fill="none">
    <g transform="rotate(-20 100 76)">
      <g stroke="currentColor" opacity=".21">
        <circle cx="102" cy="74" r="63" stroke-dasharray="1 4"/>
        <circle cx="102" cy="74" r="48"/>
        <path d="M102 7v9m0 117v9M4 74h191M60 38v35l20 20h82m-43-25V54l22-22M80 68V42H31M86 89v17H56V67"/>
      </g>
      <g stroke="currentColor" stroke-width="5" opacity=".48">
        <path d="M25 35H99M49 63h130M42 88h130M45 49l-30 83"/>
      </g>
      <path d="M25 35H99M49 63h130M42 88h130M45 49l-30 83" stroke="var(--fra-sky)" stroke-dasharray="4 3"/>
      <g font-size="10" font-weight="600" fill="currentColor"><text x="23" y="79">07</text><text x="173" y="79">25</text></g>
      <g transform="rotate(${bearing} 104 75)">
        <path stroke="currentColor" stroke-width="2" d="M139 70l6 5-6 5m9-10 6 5-6 5"/>
        <g transform="translate(104 75)">
          <path class="${changed ? "fly" : ""}" fill="currentColor" stroke="var(--fra-sky)" stroke-width="1.4" stroke-linejoin="round" d="M30 0Q28-4 19-4H8L-5-29H-10L-5-4L-19-3L-25-12H-29L-26 0L-29 12H-25L-19 3L-5 4L-10 29H-5L8 4H19Q28 4 30 0Z"/>
        </g>
      </g>
    </g></svg>`;
}
