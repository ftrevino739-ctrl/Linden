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
    private let progressView = UIProgressView(progressViewStyle: .default)
    private var backButton: UIButton?
    private var forwardButton: UIButton?
    private var progressObservation: NSKeyValueObservation?
    private let background = UIColor(red: 16.0 / 255.0, green: 17.0 / 255.0, blue: 19.0 / 255.0, alpha: 1)
    private let surface = UIColor(red: 28.0 / 255.0, green: 30.0 / 255.0, blue: 33.0 / 255.0, alpha: 1)
    private let brass = UIColor(red: 214.0 / 255.0, green: 196.0 / 255.0, blue: 155.0 / 255.0, alpha: 1)
    private var currentQuery = ""
    private var isShowingSearch = true
    private var searchTask: URLSessionDataTask?
    private var searchRequestID = 0

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = background
        configureWebView()
        buildBrowserChrome()
        observePageProgress()
        performSearch(query: "")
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

    private func observePageProgress() {
        progressView.progressTintColor = brass
        progressView.trackTintColor = UIColor(white: 1, alpha: 0.06)
        progressView.alpha = 0
        progressObservation = webView.observe(\.estimatedProgress, options: [.new]) { [weak self] webView, _ in
            DispatchQueue.main.async {
                guard let self else { return }
                self.progressView.progress = Float(webView.estimatedProgress)
                self.progressView.alpha = webView.estimatedProgress >= 1 ? 0 : 1
            }
        }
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
        subtitle.text = "NAVEGADOR"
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
        progressView.translatesAutoresizingMaskIntoConstraints = false
        pageContainer.addSubview(progressView)

        let home = makeButton("house", label: "Inicio", action: #selector(goHome))
        let back = makeButton("chevron.left", label: "Atrás", action: #selector(goBack))
        let forward = makeButton("chevron.right", label: "Adelante", action: #selector(goForward))
        let refresh = makeButton("arrow.clockwise", label: "Recargar", action: #selector(reloadPage))
        let share = makeButton("square.and.arrow.up", label: "Compartir", action: #selector(sharePage))
        backButton = back
        forwardButton = forward
        controls.addArrangedSubview(home)
        controls.addArrangedSubview(back)
        controls.addArrangedSubview(forward)
        controls.addArrangedSubview(refresh)
        controls.addArrangedSubview(share)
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

            progressView.topAnchor.constraint(equalTo: header.bottomAnchor, constant: 1),
            progressView.leadingAnchor.constraint(equalTo: pageContainer.leadingAnchor),
            progressView.trailingAnchor.constraint(equalTo: pageContainer.trailingAnchor),
            progressView.heightAnchor.constraint(equalToConstant: 2),

            webView.topAnchor.constraint(equalTo: progressView.bottomAnchor, constant: 8),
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
                return Self.searchBaseURL.absoluteString
            }
            defer { linden_string_free(value) }
            return String(cString: value)
        }

        guard let url = URL(string: resolved) else { return }
        if Self.isSearchURL(url) {
            let query = URLComponents(url: url, resolvingAgainstBaseURL: false)?
                .queryItems?.first(where: { $0.name == "q" })?.value ?? ""
            performSearch(query: query)
        } else {
            isShowingSearch = false
            addressField.text = resolved
            webView.load(URLRequest(url: url))
        }
        addressField.resignFirstResponder()
    }

    private func performSearch(query rawQuery: String) {
        let query = String(rawQuery.trimmingCharacters(in: .whitespacesAndNewlines).prefix(200))
        currentQuery = query
        isShowingSearch = true
        searchRequestID += 1
        let requestID = searchRequestID
        searchTask?.cancel()
        addressField.text = query

        guard !query.isEmpty else {
            let html = renderSearchHTML(query: "", providerJSON: "")
            webView.loadHTMLString(html, baseURL: Self.searchBaseURL)
            return
        }

        var components = URLComponents(string: Self.searchAPIURL)!
        components.queryItems = [
            URLQueryItem(name: "action", value: "query"),
            URLQueryItem(name: "list", value: "search"),
            URLQueryItem(name: "srsearch", value: query),
            URLQueryItem(name: "srlimit", value: "16"),
            URLQueryItem(name: "format", value: "json"),
            URLQueryItem(name: "formatversion", value: "2"),
            URLQueryItem(name: "utf8", value: "1"),
            URLQueryItem(name: "origin", value: "*")
        ]
        guard let url = components.url else {
            let html = renderSearchHTML(query: query, providerJSON: "")
            webView.loadHTMLString(html, baseURL: Self.searchBaseURL)
            return
        }

        var request = URLRequest(url: url, timeoutInterval: 15)
        request.setValue(
            "LindenBrowser/0.3 (iOS; WebKit)",
            forHTTPHeaderField: "User-Agent"
        )
        request.setValue("application/json", forHTTPHeaderField: "Accept")

        searchTask = URLSession.shared.dataTask(with: request) { [weak self] data, response, error in
            let status = (response as? HTTPURLResponse)?.statusCode ?? 0
            let providerJSON: String
            if error == nil, (200..<300).contains(status), let data, data.count <= Self.maxProviderBytes {
                providerJSON = String(data: data, encoding: .utf8) ?? ""
            } else {
                NSLog("Linden Search request failed: %@ (HTTP %ld)", error?.localizedDescription ?? "invalid response", status)
                providerJSON = ""
            }

            let html = self?.renderSearchHTML(query: query, providerJSON: providerJSON) ?? ""
            DispatchQueue.main.async {
                guard let self, self.searchRequestID == requestID,
                      !self.isBeingDismissed, self.viewIfLoaded?.window != nil else { return }
                self.webView.loadHTMLString(html, baseURL: Self.searchBaseURL)
            }
        }
        searchTask?.resume()
    }

    private func renderSearchHTML(query: String, providerJSON: String) -> String {
        query.withCString { queryPointer in
            providerJSON.withCString { htmlPointer in
                guard let value = linden_render_search_html(queryPointer, htmlPointer) else {
                    return "<html><body style='background:#101113;color:white'>Search de Linden no pudo renderizarse.</body></html>"
                }
                defer { linden_string_free(value) }
                return String(cString: value)
            }
        }
    }

    @objc private func goHome() {
        performSearch(query: "")
    }

    @objc private func goBack() {
        if webView.canGoBack { webView.goBack() }
    }

    @objc private func goForward() {
        if webView.canGoForward { webView.goForward() }
    }

    @objc private func sharePage() {
        guard let url = webView.url ?? URL(string: Self.searchBaseURL.absoluteString) else { return }
        let activity = UIActivityViewController(activityItems: [url], applicationActivities: nil)
        if let popover = activity.popoverPresentationController {
            popover.sourceView = view
            popover.sourceRect = CGRect(x: view.bounds.midX, y: view.bounds.maxY - 30, width: 1, height: 1)
        }
        present(activity, animated: true)
    }

    @objc private func reloadPage() {
        if isShowingSearch {
            performSearch(query: currentQuery)
        } else {
            webView.reload()
        }
    }

    private func updateNavigationControls() {
        backButton?.isEnabled = webView.canGoBack
        forwardButton?.isEnabled = webView.canGoForward
        backButton?.alpha = webView.canGoBack ? 1 : 0.38
        forwardButton?.alpha = webView.canGoForward ? 1 : 0.38
    }

    func textFieldShouldReturn(_ textField: UITextField) -> Bool {
        loadAddress()
        return true
    }

    private static func isSearchURL(_ url: URL) -> Bool {
        url.scheme?.lowercased() == "https" &&
            url.host?.lowercased() == searchHost &&
            url.path == searchPath
    }

    private static let searchHost = "example.org"
    private static let searchPath = "/search"
    private static let searchBaseURL = URL(string: "https://example.org/search?q=")!
    private static let searchAPIURL = "https://es.wikipedia.org/w/api.php"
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
        if let url = navigationAction.request.url, Self.isSearchURL(url) {
            let query = URLComponents(url: url, resolvingAgainstBaseURL: false)?
                .queryItems?.first(where: { $0.name == "q" })?.value ?? ""
            decisionHandler(.cancel)
            performSearch(query: query)
            return
        }
        decisionHandler(.allow)
    }

    func webView(_ webView: WKWebView, didStartProvisionalNavigation navigation: WKNavigation!) {
        progressView.progress = 0.05
        progressView.alpha = 1
        if let url = webView.url, !Self.isSearchURL(url) {
            isShowingSearch = false
            addressField.text = url.absoluteString
        }
        updateNavigationControls()
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        guard let url = webView.url, !Self.isSearchURL(url) else { return }
        isShowingSearch = false
        addressField.text = url.absoluteString
        updateNavigationControls()
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        updateNavigationControls()
        progressView.alpha = 0
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        updateNavigationControls()
        progressView.alpha = 0
        guard (error as NSError).code != NSURLErrorCancelled else { return }
        let alert = UIAlertController(title: "No se pudo abrir la página", message: error.localizedDescription, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "Aceptar", style: .default))
        if presentedViewController == nil { present(alert, animated: true) }
    }
}
