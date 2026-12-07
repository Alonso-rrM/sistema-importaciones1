import { Component } from 'react'

/**
 * Si una pantalla falla al dibujarse, se muestra este aviso en lugar de dejar la página en blanco.
 * (Los límites de error de React solo pueden ser clases.)
 */
export default class LimiteDeErrores extends Component {
  state = { fallo: false }

  static getDerivedStateFromError() {
    return { fallo: true }
  }

  componentDidCatch(error) {
    console.error('Error al dibujar la pantalla:', error)
  }

  render() {
    if (!this.state.fallo) return this.props.children
    return (
      <div role="alert" className="m-8 max-w-xl rounded-xl border border-red-300 bg-red-50 p-6 text-red-900">
        <h2 className="text-lg font-bold">Algo salió mal en esta pantalla</h2>
        <p className="mt-2 text-sm">
          Sus datos no se perdieron. Recargue la página; si el problema continúa, avise a Sistemas.
        </p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="mt-4 rounded-lg bg-red-700 px-4 py-2 text-sm font-semibold text-white hover:bg-red-800"
        >
          Recargar la página
        </button>
      </div>
    )
  }
}
