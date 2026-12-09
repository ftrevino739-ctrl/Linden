import SwiftUI
import UIKit
import WebKit

struct BrowserScreen: UIViewControllerRepresentable {
    func makeUIViewController(context: Context) -> LindenBrowserController {
        LindenBrowserController()
    }

    func updateUIViewController(_ controller: LindenBrowserController, context: Context) {}
}

final class LindenBrowserController: UIViewController, UITextFieldDelegate {
    private let addressField = UITextField()
    private let webView = WKWebView(frame: .zero)
    private let background = UIColor(red: 16.0 / 255.0, green: 17.0 / 255.0, blue: 19.0 / 255.0, alpha: 1)
    private let surface = UIColor(red: 28.0 / 255.0, green: 30.0 / 255.0, blue: 33.0 / 255.0, alpha: 1)
    private let brass = UIColor(red: 214.0 / 255.0, green: 196.0 / 255.0, blue: 155.0 / 255.0, alpha: 1)

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = background
        buildBrowserChrome()
        webView.allowsBackForwardNavigationGestures = true
        webView.uiDelegate = self
        webView.navigationDelegate = self
        webView.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(webView)

        NSLayoutConstraint.activate([
            webView.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor, constant: 112),
            webView.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            webView.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            webView.bottomAnchor.constraint(equalTo: view.safeAreaLayoutGuide.bottomAnchor, constant: -54)
        ])

        performQSearch(query: "")
    }

    private func buildBrowserChrome() {
        let brand = UILabel()
        brand.text = "LINDEN  ·  QSEARCH"
        brand.font = .systemFont(ofSize: 12, weight: .semibold)
        brand.textColor = brass
        brand.translatesAutoresizingMaskIntoConstraints = false

        addressField.delegate = self
        addressField.autocapitalizationType = .none
        addressField.autocorrectionType = .no
        addressField.spellCheckingType = .no
        addressField.keyboardType = .URL
        addressField.returnKeyType = .go
        addressField.textColor = .white
        addressField.tintColor = brass
        addressField.font = .systemFont(ofSize: 15)
        addressField.placeholder = "Buscar o escribir dirección"
        addressField.backgroundColor = surface
        addressField.layer.cornerRadius = 10
        addressField.layer.borderWidth = 1
        addressField.layer.borderColor = UIColor(white: 1, alpha: 0.10).cgColor
        addressField.clearButtonMode = .whileEditing
        addressField.translatesAutoresizingMaskIntoConstraints = false
        addressField.setLeftPadding(12)

        let go = makeButton("Ir", action: #selector(loadAddress))
        let row = UIStackView(arrangedSubviews: [addressField, go])
        row.axis = .horizontal
        row.spacing = 8
        row.translatesAutoresizingMaskIntoConstraints = false

        let header = UIView()
        header.backgroundColor = UIColor(red: 21.0 / 255.0, green: 22.0 / 255.0, blue: 25.0 / 255.0, alpha: 1)
        header.translatesAutoresizingMaskIntoConstraints = false
        header.addSubview(brand)
        header.addSubview(row)
        view.addSubview(header)

        NSLayoutConstraint.activate([
            header.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor),
            header.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            header.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            header.heightAnchor.constraint(equalToConstant: 112),
            brand.leadingAnchor.constraint(equalTo: header.leadingAnchor, constant: 18),
            brand.topAnchor.constraint(equalTo: header.topAnchor, constant: 12),
            row.leadingAnchor.constraint(equalTo: header.leadingAnchor, constant: 16),
            row.trailingAnchor.constraint(equalTo: header.trailingAnchor, constant: -16),
            row.topAnchor.constraint(equalTo: brand.bottomAnchor, constant: 10),
            row.heightAnchor.constraint(equalToConstant: 48),
            go.widthAnchor.constraint(equalToConstant: 58)
        ])

        let back = makeButton("‹", action: #selector(goBack))
        let forward = makeButton("›", action: #selector(goForward))
        let refresh = makeButton("↻", action: #selector(reloadPage))
        let controls = UIStackView(arrangedSubviews: [back, forward, refresh])
        controls.axis = .horizontal
        controls.distribution = .fillEqually
        controls.spacing = 14
        controls.backgroundColor = UIColor(red: 21.0 / 255.0, green: 22.0 / 255.0, blue: 25.0 / 255.0, alpha: 1)
        controls.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(controls)

        NSLayoutConstraint.activate([
            controls.leadingAnchor.constraint(equalTo: view.leadingAnchor, constant: 16),
            controls.trailingAnchor.constraint(equalTo: view.trailingAnchor, constant: -16),
            controls.bottomAnchor.constraint(equalTo: view.safeAreaLayoutGuide.bottomAnchor, constant: -6),
            controls.heightAnchor.constraint(equalToConstant: 44)
        ])
    }

    private func makeButton(_ title: String, action: Selector) -> UIButton {
        let button = UIButton(type: .system)
        button.setTitle(title, for: .normal)
        button.setTitleColor(brass, for: .normal)
        button.titleLabel?.font = .systemFont(ofSize: title == "Ir" ? 15 : 24, weight: .medium)
        button.backgroundColor = surface
        button.layer.cornerRadius = 9
        button.layer.borderWidth = 1
        button.layer.borderColor = UIColor(white: 1, alpha: 0.10).cgColor
        button.addTarget(self, action: action, for: .touchUpInside)
        return button
    }

    @objc private func loadAddress() {
        guard let text = addressField.text, !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else {
            return
        }

        let resolved = text.withCString { input -> String in
            guard let value = linden_resolve_input(input) else {
                return "https://qsearch.linden.invalid/"
            }
            defer { linden_string_free(value) }
            return String(cString: value)
        }

        guard let url = URL(string: resolved) else { return }
        if url.host == Self.qsearchHost {
            let query = URLComponents(url: url, resolvingAgainstBaseURL: false)?
                .queryItems?.first(where: { $0.name == "q" })?.value ?? ""
            performQSearch(query: query)
        } else {
            addressField.text = resolved
            webView.load(URLRequest(url: url))
        }
        addressField.resignFirstResponder()
    }

    private func performQSearch(query rawQuery: String) {
        let query = String(rawQuery.trimmingCharacters(in: .whitespacesAndNewlines).prefix(200))
        addressField.text = query.isEmpty ? "QSearch · Buscar" : query

        guard !query.isEmpty else {
            let html = renderQSearchHTML(query: "", providerHTML: "")
            webView.loadHTMLString(html, baseURL: Self.qsearchBaseURL)
            return
        }

        var components = URLComponents(string: Self.searchProviderURL)!
        components.queryItems = [URLQueryItem(name: "q", value: query)]
        guard let url = components.url else {
            let html = renderQSearchHTML(query: query, providerHTML: "")
            webView.loadHTMLString(html, baseURL: Self.qsearchBaseURL)
            return
        }

        var request = URLRequest(url: url, timeoutInterval: 15)
        request.setValue(
            "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile Safari/604.1",
            forHTTPHeaderField: "User-Agent"
        )
        request.setValue("text/html,application/xhtml+xml", forHTTPHeaderField: "Accept")

        URLSession.shared.dataTask(with: request) { [weak self] data, response, error in
            let status = (response as? HTTPURLResponse)?.statusCode ?? 0
            let providerHTML: String
            if error == nil, (200..<300).contains(status), let data {
                providerHTML = String(data: data, encoding: .utf8) ?? ""
            } else {
                NSLog("Linden QSearch provider error: %@ (HTTP %ld)", error?.localizedDescription ?? "invalid response", status)
                providerHTML = ""
            }
            let html = self?.renderQSearchHTML(query: query, providerHTML: providerHTML) ?? ""
            DispatchQueue.main.async {
                guard let self, !self.isBeingDismissed, self.viewIfLoaded?.window != nil else { return }
                self.webView.loadHTMLString(html, baseURL: Self.qsearchBaseURL)
            }
        }.resume()
    }

    private func renderQSearchHTML(query: String, providerHTML: String) -> String {
        query.withCString { queryPointer in
            providerHTML.withCString { htmlPointer in
                guard let value = linden_render_search_html(queryPointer, htmlPointer) else {
                    return "<html><body style='background:#101113;color:white'>QSearch de Linden no pudo renderizarse.</body></html>"
                }
                defer { linden_string_free(value) }
                return String(cString: value)
            }
        }
    }

    @objc private func goBack() {
        if webView.canGoBack { webView.goBack() }
    }

    @objc private func goForward() {
        if webView.canGoForward { webView.goForward() }
    }

    @objc private func reloadPage() {
        if let current = webView.url, current.host == Self.qsearchHost {
            let query = URLComponents(url: current, resolvingAgainstBaseURL: false)?
                .queryItems?.first(where: { $0.name == "q" })?.value ?? ""
            performQSearch(query: query)
        } else {
            webView.reload()
        }
    }

    func textFieldShouldReturn(_ textField: UITextField) -> Bool {
        loadAddress()
        return true
    }

    private static let qsearchHost = "qsearch.linden.invalid"
    private static let qsearchBaseURL = URL(string: "https://qsearch.linden.invalid/")!
    private static let searchProviderURL = "https://html.duckduckgo.com/html/"
}

private extension UITextField {
    func setLeftPadding(_ value: CGFloat) {
        let spacer = UIView(frame: CGRect(x: 0, y: 0, width: value, height: 1))
        leftView = spacer
        leftViewMode = .always
    }
}

extension LindenBrowserController: WKUIDelegate {
    func webView(
        _ webView: WKWebView,
        createWebViewWith configuration: WKWebViewConfiguration,
        for navigationAction: WKNavigationAction,
        windowFeatures: WKWindowFeatures
    ) -> WKWebView? {
        // Keep target="_blank" links inside Linden's current browser surface.
        guard navigationAction.targetFrame == nil else { return nil }
        webView.load(navigationAction.request)
        return nil
    }
}

extension LindenBrowserController: WKNavigationDelegate {
    func webView(
        _ webView: WKWebView,
        decidePolicyFor navigationAction: WKNavigationAction,
        decisionHandler: @escaping (WKNavigationActionPolicy) -> Void
    ) {
        if let url = navigationAction.request.url, url.host == Self.qsearchHost {
            let query = URLComponents(url: url, resolvingAgainstBaseURL: false)?
                .queryItems?.first(where: { $0.name == "q" })?.value ?? ""
            decisionHandler(.cancel)
            performQSearch(query: query)
            return
        }
        decisionHandler(.allow)
    }

    func webView(_ webView: WKWebView, didStartProvisionalNavigation navigation: WKNavigation!) {
        if let url = webView.url, url.host != Self.qsearchHost {
            addressField.text = url.absoluteString
        }
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        if let url = webView.url, url.host != Self.qsearchHost {
            addressField.text = url.absoluteString
        }
    }
}
