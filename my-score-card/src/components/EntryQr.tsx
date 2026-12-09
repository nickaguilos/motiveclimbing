import { useEffect, useState } from 'react'
import QRCode from 'qrcode'

export function EntryQr() {
  const loginUrl = `${window.location.origin}${window.location.pathname}#/login`
  const [image, setImage] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    QRCode.toDataURL(loginUrl, { errorCorrectionLevel: 'M', margin: 3, width: 320 })
      .then((url) => { if (active) setImage(url) })
      .catch(() => { if (active) setError('Could not generate the QR code.') })
    return () => { active = false }
  }, [loginUrl])

  return <section className="content-card entry-qr-card" aria-labelledby="entry-qr-heading">
    <div className="section-heading"><div><h2 id="entry-qr-heading">Registration desk QR</h2><p className="small text-muted mb-0">One code for every competitor. Give each climber their own number and PIN separately.</p></div></div>
    {image && <img className="entry-qr-image" src={image} alt="QR code opening the competitor login page" width="320" height="320" />}
    {error && <p role="alert" className="text-danger">{error}</p>}
    <p className="small text-break mt-3 mb-3"><a href={loginUrl}>{loginUrl}</a></p>
    {image && <a className="btn btn-primary" href={image} download="motive-scorecard-login-qr.png"><i className="bi bi-download me-2" aria-hidden="true" />Download QR</a>}
    <p className="small text-muted mt-3 mb-0">This link contains no competitor number or PIN. Replace the local preview URL with the published site before printing.</p>
  </section>
}
