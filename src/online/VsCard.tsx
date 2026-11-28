/** Both scores side by side on the challenge result screen. */
export function VsCard({ me, them, themName, meName, unit }: { me: number; them: number; themName: string; meName: string; unit: string }) {
  return (
    <div className="on-vs" style={{ margin: '8px 0 12px' }}>
      <div>
        <div className={`score ${me > them ? 'win' : ''}`}>{me}</div>
        <b>{meName}</b>
      </div>
      <small className="muted">{unit}</small>
      <div>
        <div className={`score ${them > me ? 'win' : ''}`}>{them}</div>
        <b>{themName}</b>
      </div>
    </div>
  );
}
