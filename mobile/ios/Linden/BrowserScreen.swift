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
    private let pageContainer = UIView()
    private let header = UIView()
    private let controls = UIStackView()
    private let background = UIColor(red: 16.0 / 255.0, green: 17.0 / 255.0, blue: 19.0 / 255.0, alpha: 1)
    private let surface = UIColor(red: 28.0 / 255.0, green: 30.0 / 255.0, blue: 33.0 / 255.0, alpha: 1)
    private let brass = UIColor(red: 214.0 / 255.0, green: 196.0 / 255.0, blue: 155.0 / 255.0, alpha: 1)
    private var currentQuery = ""
    private var isShowingQSearch = true
    private var searchTask: URLSessionDataTask?
    private var searchRequestID = 0

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = background
        configureWebView()
        buildBrowserChrome()
        performQSearch(query: "")
    }

    private func configureWebView() {
        webView.allowsBackForwardNavigationGestures = true
        webView.uiDelegate = self
        webView.navigationDelegate = self
        webView.isOpaque = false
        webView.backgroundColor = background
        webView.scrollView.backgroundColor = background
        webView.scrollView.contentInsetAdjustmentBehavior = .never
    }

    private func buildBrowserChrome() {
        pageContainer.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(pageContainer)

        NSLayoutConstraint.activate([
            pageContainer.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor),
            pageContainer.bottomAnchor.constraint(equalTo: view.safeAreaLayoutGuide.bottomAnchor, constant: -6),
            pageContainer.centerXAnchor.constraint(equalTo: view.centerXAnchor),
            pageContainer.widthAnchor.constraint(equalTo: view.safeAreaLayoutGuide.widthAnchor, constant: -28).withPriority(.defaultHigh),
            pageContainer.widthAnchor.constraint(lessThanOrEqualToConstant: 1120),
            pageContainer.leadingAnchor.constraint(greaterThanOrEqualTo: view.leadingAnchor, constant: 14),
            pageContainer.trailingAnchor.constraint(lessThanOrEqualTo: view.trailingAnchor, constant: -14)
        ])

        header.backgroundColor = UIColor(red: 21.0 / 255.0, green: 22.0 / 255.0, blue: 25.0 / 255.0, alpha: 1)
        header.layer.cornerRadius = 16
        header.layer.borderWidth = 1
        header.layer.borderColor = UIColor(white: 1, alpha: 0.07).cgColor
        header.translatesAutoresizingMaskIntoConstraints = false
        pageContainer.addSubview(header)

        let mark = UIImageView(image: UIImage(named: "LindenMark") ?? UIImage(systemName: "drop.fill"))
        mark.contentMode = .scaleAspectFit
        mark.tintColor = brass
        mark.accessibilityLabel = "Linden"
        mark.translatesAutoresizingMaskIntoConstraints = false

        let name = UILabel()
        name.text = "LINDEN"
        name.textColor = brass
        name.font = .systemFont(ofSize: 13, weight: .semibold)
        name.textAlignment = .left

        let subtitle = UILabel()
        subtitle.text = "QSEARCH  ·  BROWSER"
        subtitle.textColor = UIColor(red: 151.0 / 255.0, green: 139.0 / 255.0, blue: 115.0 / 255.0, alpha: 1)
        subtitle.font = .systemFont(ofSize: 9, weight: .medium)
        subtitle.textAlignment = .left

        let brandLabels = UIStackView(arrangedSubviews: [name, subtitle])
        brandLabels.axis = .vertical
        brandLabels.spacing = 2
        brandLabels.alignment = .leading

        let brand = UIStackView(arrangedSubviews: [mark, brandLabels])
        brand.axis = .horizontal
        brand.spacing = 10
        brand.alignment = .center
        brand.translatesAutoresizingMaskIntoConstraints = false
        header.addSubview(brand)

        addressField.delegate = self
        addressField.autocapitalizationType = .none
        addressField.autocorrectionType = .no
        addressField.spellCheckingType = .no
        addressField.keyboardType = .webSearch
        addressField.returnKeyType = .search
        addressField.textColor = .white
        addressField.tintColor = brass
        addressField.font = .systemFont(ofSize: 15)
        addressField.placeholder = "Buscar o escribir una dirección"
        addressField.backgroundColor = surface
        addressField.layer.cornerRadius = 11
        addressField.layer.borderWidth = 1
        addressField.layer.borderColor = UIColor(white: 1, alpha: 0.10).cgColor
        addressField.clearButtonMode = .whileEditing
        addressField.translatesAutoresizingMaskIntoConstraints = false
        addressField.setLeftPadding(13)

        let go = UIButton(type: .system)
        go.setTitle("Buscar", for: .normal)
        go.setTitleColor(UIColor(red: 25.0 / 255.0, green: 21.0 / 255.0, blue: 15.0 / 255.0, alpha: 1), for: .normal)
        go.titleLabel?.font = .systemFont(ofSize: 14, weight: .semibold)
        go.backgroundColor = brass
        go.layer.cornerRadius = 11
        go.addTarget(self, action: #selector(loadAddress), for: .touchUpInside)

        let addressRow = UIStackView(arrangedSubviews: [addressField, go])
        addressRow.axis = .horizontal
        addressRow.spacing = 9
        addressRow.alignment = .fill
        addressRow.translatesAutoresizingMaskIntoConstraints = false
        header.addSubview(addressRow)

        webView.translatesAutoresizingMaskIntoConstraints = false
        pageContainer.addSubview(webView)

        let home = makeButton("house", label: "Inicio", action: #selector(goHome))
        let back = makeButton("chevron.left", label: "Atrás", action: #selector(goBack))
        let forward = makeButton("chevron.right", label: "Adelante", action: #selector(goForward))
        let refresh = makeButton("arrow.clockwise", label: "Recargar", action: #selector(reloadPage))
        controls.addArrangedSubview(home)
        controls.addArrangedSubview(back)
        controls.addArrangedSubview(forward)
        controls.addArrangedSubview(refresh)
        controls.axis = .horizontal
        controls.distribution = .fillEqually
        controls.spacing = 10
        controls.translatesAutoresizingMaskIntoConstraints = false
        pageContainer.addSubview(controls)

        NSLayoutConstraint.activate([
            header.topAnchor.constraint(equalTo: pageContainer.topAnchor),
            header.leadingAnchor.constraint(equalTo: pageContainer.leadingAnchor),
            header.trailingAnchor.constraint(equalTo: pageContainer.trailingAnchor),
            header.heightAnchor.constraint(equalToConstant: 112),

            brand.leadingAnchor.constraint(equalTo: header.leadingAnchor, constant: 16),
            brand.topAnchor.constraint(equalTo: header.topAnchor, constant: 10),
            mark.widthAnchor.constraint(equalToConstant: 31),
            mark.heightAnchor.constraint(equalToConstant: 37),

            addressRow.leadingAnchor.constraint(equalTo: header.leadingAnchor, constant: 14),
            addressRow.trailingAnchor.constraint(equalTo: header.trailingAnchor, constant: -14),
            addressRow.topAnchor.constraint(equalTo: brand.bottomAnchor, constant: 8),
            addressRow.heightAnchor.constraint(equalToConstant: 48),
            go.widthAnchor.constraint(equalToConstant: 84),

            webView.topAnchor.constraint(equalTo: header.bottomAnchor, constant: 12),
            webView.leadingAnchor.constraint(equalTo: pageContainer.leadingAnchor),
            webView.trailingAnchor.constraint(equalTo: pageContainer.trailingAnchor),
            webView.bottomAnchor.constraint(equalTo: controls.topAnchor, constant: -12),

            controls.leadingAnchor.constraint(equalTo: pageContainer.leadingAnchor),
            controls.trailingAnchor.constraint(equalTo: pageContainer.trailingAnchor),
            controls.bottomAnchor.constraint(equalTo: pageContainer.bottomAnchor),
            controls.heightAnchor.constraint(equalToConstant: 48)
        ])
    }

    private func makeButton(_ symbol: String, label: String, action: Selector) -> UIButton {
        let button = UIButton(type: .system)
        button.setImage(UIImage(systemName: symbol), for: .normal)
        button.tintColor = brass
        button.accessibilityLabel = label
        button.backgroundColor = surface
        button.layer.cornerRadius = 11
        button.layer.borderWidth = 1
        button.layer.borderColor = UIColor(white: 1, alpha: 0.08).cgColor
        button.addTarget(self, action: action, for: .touchUpInside)
        return button
    }

    @objc private func loadAddress() {
        guard let text = addressField.text,
              !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else {
            return
        }

        let resolved = text.withCString { input -> String in
            guard let value = linden_resolve_input(input) else {
                return Self.qsearchBaseURL.absoluteString
            }
            defer { linden_string_free(value) }
            return String(cString: value)
        }

        guard let url = URL(string: resolved) else { return }
        if Self.isQSearchURL(url) {
            let query = URLComponents(url: url, resolvingAgainstBaseURL: false)?
                .queryItems?.first(where: { $0.name == "q" })?.value ?? ""
            performQSearch(query: query)
        } else {
            isShowingQSearch = false
            addressField.text = resolved
            webView.load(URLRequest(url: url))
        }
        addressField.resignFirstResponder()
    }

    private func performQSearch(query rawQuery: String) {
        let query = String(rawQuery.trimmingCharacters(in: .whitespacesAndNewlines).prefix(200))
        currentQuery = query
        isShowingQSearch = true
        searchRequestID += 1
        let requestID = searchRequestID
        searchTask?.cancel()
        addressField.text = query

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
            "Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1",
            forHTTPHeaderField: "User-Agent"
        )
        request.setValue("text/html,application/xhtml+xml", forHTTPHeaderField: "Accept")

        searchTask = URLSession.shared.dataTask(with: request) { [weak self] data, response, error in
            let status = (response as? HTTPURLResponse)?.statusCode ?? 0
            let providerHTML: String
            if error == nil, (200..<300).contains(status), let data, data.count <= Self.maxProviderBytes {
                providerHTML = String(data: data, encoding: .utf8) ?? ""
            } else {
                NSLog("Linden QSearch request failed: %@ (HTTP %ld)", error?.localizedDescription ?? "invalid response", status)
                providerHTML = ""
            }

            let html = self?.renderQSearchHTML(query: query, providerHTML: providerHTML) ?? ""
            DispatchQueue.main.async {
                guard let self, self.searchRequestID == requestID,
                      !self.isBeingDismissed, self.viewIfLoaded?.window != nil else { return }
                self.webView.loadHTMLString(html, baseURL: Self.qsearchBaseURL)
            }
        }
        searchTask?.resume()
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

    @objc private func goHome() {
        performQSearch(query: "")
    }

    @objc private func goBack() {
        if webView.canGoBack { webView.goBack() }
    }

    @objc private func goForward() {
        if webView.canGoForward { webView.goForward() }
    }

    @objc private func reloadPage() {
        if isShowingQSearch {
            performQSearch(query: currentQuery)
        } else {
            webView.reload()
        }
    }

    func textFieldShouldReturn(_ textField: UITextField) -> Bool {
        loadAddress()
        return true
    }

    private static func isQSearchURL(_ url: URL) -> Bool {
        url.scheme?.lowercased() == "https" &&
            url.host?.lowercased() == qsearchHost &&
            url.path == qsearchPath
    }

    private static let qsearchHost = "example.org"
    private static let qsearchPath = "/search"
    private static let qsearchBaseURL = URL(string: "https://example.org/search?q=")!
    private static let searchProviderURL = "https://html.duckduckgo.com/html/"
    private static let maxProviderBytes = 1_500_000
}

private extension NSLayoutConstraint {
    func withPriority(_ priority: UILayoutPriority) -> NSLayoutConstraint {
        self.priority = priority
        return self
    }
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
        if let url = navigationAction.request.url, Self.isQSearchURL(url) {
            let query = URLComponents(url: url, resolvingAgainstBaseURL: false)?
                .queryItems?.first(where: { $0.name == "q" })?.value ?? ""
            decisionHandler(.cancel)
            performQSearch(query: query)
            return
        }
        decisionHandler(.allow)
    }

    func webView(_ webView: WKWebView, didStartProvisionalNavigation navigation: WKNavigation!) {
        guard let url = webView.url, !Self.isQSearchURL(url) else { return }
        isShowingQSearch = false
        addressField.text = url.absoluteString
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        guard let url = webView.url, !Self.isQSearchURL(url) else { return }
        isShowingQSearch = false
        addressField.text = url.absoluteString
    }
}
