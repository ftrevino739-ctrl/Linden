import SwiftUI
import UIKit
import WebKit

private struct LindenStoredPage: Decodable {
    let title: String
    let url: String
    let timestamp: UInt64
}

struct BrowserScreen: UIViewControllerRepresentable {
    func makeUIViewController(context: Context) -> LindenBrowserController {
        LindenBrowserController()
    }

    func updateUIViewController(_ controller: LindenBrowserController, context: Context) {}
}

final class LindenBrowserController: UIViewController, UITextFieldDelegate {
    private let addressField = UITextField()
    private var webView = WKWebView(frame: .zero)
    private var tabs: [WKWebView] = []
    private var activeTab = 0
    private var tabQueries: [ObjectIdentifier: String] = [:]
    private let tabBar = UIStackView()
    private let pageContainer = UIView()
    private let header = UIView()
    private let headerGlass = UIVisualEffectView(effect: UIBlurEffect(style: .systemThinMaterialDark))
    private let toolbarGlass = UIVisualEffectView(effect: UIBlurEffect(style: .systemThinMaterialDark))
    private let controls = UIStackView()
    private let progressView = UIProgressView(progressViewStyle: .default)
    private var backButton: UIButton?
    private var forwardButton: UIButton?
    private var progressObservation: NSKeyValueObservation?
    private let background = UIColor(red: 16.0 / 255.0, green: 17.0 / 255.0, blue: 19.0 / 255.0, alpha: 1)
    private let surface = UIColor(red: 28.0 / 255.0, green: 30.0 / 255.0, blue: 33.0 / 255.0, alpha: 1)
    private let brass = UIColor(red: 214.0 / 255.0, green: 196.0 / 255.0, blue: 155.0 / 255.0, alpha: 1)
    private var currentQuery: String {
        get { tabQueries[ObjectIdentifier(webView)] ?? "" }
        set { tabQueries[ObjectIdentifier(webView)] = newValue }
    }
    private var isShowingSearch = true

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = background
        configureWebView(webView)
        tabs = [webView]
        buildBrowserChrome()
        observePageProgress()
        performSearch(query: "")
        refreshTabBar()
    }

    private func configureWebView(_ view: WKWebView) {
        view.allowsBackForwardNavigationGestures = true
        view.uiDelegate = self
        view.navigationDelegate = self
        view.isOpaque = false
        view.backgroundColor = background
        view.scrollView.backgroundColor = background
        view.scrollView.contentInsetAdjustmentBehavior = .never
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

        header.backgroundColor = .clear
        header.layer.cornerRadius = 18
        header.layer.borderWidth = 1
        header.layer.borderColor = UIColor(white: 1, alpha: 0.10).cgColor
        header.clipsToBounds = true
        header.translatesAutoresizingMaskIntoConstraints = false
        pageContainer.addSubview(header)

        headerGlass.translatesAutoresizingMaskIntoConstraints = false
        header.addSubview(headerGlass)
        NSLayoutConstraint.activate([
            headerGlass.topAnchor.constraint(equalTo: header.topAnchor),
            headerGlass.leadingAnchor.constraint(equalTo: header.leadingAnchor),
            headerGlass.trailingAnchor.constraint(equalTo: header.trailingAnchor),
            headerGlass.bottomAnchor.constraint(equalTo: header.bottomAnchor)
        ])

        let mark = UIImageView(image: UIImage(named: "LindenMark") ?? UIImage(systemName: "drop.fill"))
        mark.contentMode = .scaleAspectFit
        mark.tintColor = brass
        mark.accessibilityLabel = "Linden"
        mark.translatesAutoresizingMaskIntoConstraints = false

        let brandTitle = UILabel()
        brandTitle.text = "LINDEN"
        brandTitle.textColor = UIColor(red: 0.95, green: 0.92, blue: 0.84, alpha: 1)
        brandTitle.font = .systemFont(ofSize: 13, weight: .bold)
        brandTitle.adjustsFontForContentSizeCategory = true

        let brandSubtitle = UILabel()
        brandSubtitle.text = "BROWSER"
        brandSubtitle.textColor = brass.withAlphaComponent(0.82)
        brandSubtitle.font = .systemFont(ofSize: 9, weight: .semibold)
        brandSubtitle.textAlignment = .left
        brandSubtitle.adjustsFontForContentSizeCategory = true

        let brandText = UIStackView(arrangedSubviews: [brandTitle, brandSubtitle])
        brandText.axis = .vertical
        brandText.alignment = .leading
        brandText.spacing = 1

        let brand = UIStackView(arrangedSubviews: [mark, brandText])
        brand.axis = .horizontal
        brand.spacing = 9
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
        addressField.placeholder = "Buscar"
        addressField.backgroundColor = surface
        addressField.layer.cornerRadius = 11
        addressField.layer.borderWidth = 1
        addressField.layer.borderColor = UIColor(white: 1, alpha: 0.10).cgColor
        addressField.clearButtonMode = .whileEditing
        addressField.translatesAutoresizingMaskIntoConstraints = false
        addressField.setLeftPadding(13)

        let go = UIButton(type: .system)
        go.setImage(UIImage(systemName: "arrow.up.right"), for: .normal)
        go.tintColor = UIColor(red: 25.0 / 255.0, green: 21.0 / 255.0, blue: 15.0 / 255.0, alpha: 1)
        go.accessibilityLabel = "Buscar o abrir sitio"
        go.backgroundColor = brass
        go.layer.cornerRadius = 12
        go.addTarget(self, action: #selector(loadAddress), for: .touchUpInside)

        let addressRow = UIStackView(arrangedSubviews: [addressField, go])
        addressRow.axis = .horizontal
        addressRow.spacing = 9
        addressRow.alignment = .fill
        addressRow.translatesAutoresizingMaskIntoConstraints = false
        header.addSubview(addressRow)

        webView.translatesAutoresizingMaskIntoConstraints = false
        pageContainer.addSubview(webView)
        tabBar.axis = .horizontal
        tabBar.spacing = 6
        tabBar.alignment = .fill
        tabBar.translatesAutoresizingMaskIntoConstraints = false
        pageContainer.addSubview(tabBar)

        progressView.translatesAutoresizingMaskIntoConstraints = false
        pageContainer.addSubview(progressView)

        let home = makeButton("house", label: "Inicio", action: #selector(goHome))
        let back = makeButton("chevron.left", label: "Atrás", action: #selector(goBack))
        let forward = makeButton("chevron.right", label: "Adelante", action: #selector(goForward))
        let refresh = makeButton("arrow.clockwise", label: "Recargar", action: #selector(reloadPage))
        let stop = makeButton("xmark", label: "Detener", action: #selector(stopLoading))
        let tabsButton = makeButton("square.on.square", label: "Pestañas", action: #selector(showTabs))
        let more = makeMoreButton()
        backButton = back
        forwardButton = forward
        controls.addArrangedSubview(home)
        controls.addArrangedSubview(back)
        controls.addArrangedSubview(forward)
        controls.addArrangedSubview(refresh)
        controls.addArrangedSubview(stop)
        controls.addArrangedSubview(tabsButton)
        controls.addArrangedSubview(more)
        controls.axis = .horizontal
        controls.distribution = .fillEqually
        controls.spacing = 5
        controls.translatesAutoresizingMaskIntoConstraints = false

        toolbarGlass.layer.cornerRadius = 18
        toolbarGlass.layer.borderWidth = 1
        toolbarGlass.layer.borderColor = UIColor(white: 1, alpha: 0.10).cgColor
        toolbarGlass.clipsToBounds = true
        toolbarGlass.translatesAutoresizingMaskIntoConstraints = false
        pageContainer.addSubview(toolbarGlass)
        toolbarGlass.contentView.addSubview(controls)

        NSLayoutConstraint.activate([
            header.topAnchor.constraint(equalTo: pageContainer.topAnchor),
            header.leadingAnchor.constraint(equalTo: pageContainer.leadingAnchor),
            header.trailingAnchor.constraint(equalTo: pageContainer.trailingAnchor),
            header.heightAnchor.constraint(equalToConstant: 116),

            brand.leadingAnchor.constraint(equalTo: header.leadingAnchor, constant: 15),
            brand.topAnchor.constraint(equalTo: header.topAnchor, constant: 9),
            mark.widthAnchor.constraint(equalToConstant: 27),
            mark.heightAnchor.constraint(equalToConstant: 33),

            addressRow.leadingAnchor.constraint(equalTo: header.leadingAnchor, constant: 13),
            addressRow.trailingAnchor.constraint(equalTo: header.trailingAnchor, constant: -13),
            addressRow.topAnchor.constraint(equalTo: brand.bottomAnchor, constant: 8),
            addressRow.heightAnchor.constraint(equalToConstant: 48),
            go.widthAnchor.constraint(equalToConstant: 48),

            tabBar.topAnchor.constraint(equalTo: header.bottomAnchor, constant: 8),
            tabBar.leadingAnchor.constraint(equalTo: pageContainer.leadingAnchor),
            tabBar.trailingAnchor.constraint(equalTo: pageContainer.trailingAnchor),
            tabBar.heightAnchor.constraint(equalToConstant: 32),

            progressView.topAnchor.constraint(equalTo: tabBar.bottomAnchor, constant: 1),
            progressView.leadingAnchor.constraint(equalTo: pageContainer.leadingAnchor),
            progressView.trailingAnchor.constraint(equalTo: pageContainer.trailingAnchor),
            progressView.heightAnchor.constraint(equalToConstant: 2),

            webView.topAnchor.constraint(equalTo: progressView.bottomAnchor, constant: 8),
            webView.leadingAnchor.constraint(equalTo: pageContainer.leadingAnchor),
            webView.trailingAnchor.constraint(equalTo: pageContainer.trailingAnchor),
            webView.bottomAnchor.constraint(equalTo: toolbarGlass.topAnchor, constant: -12),

            toolbarGlass.leadingAnchor.constraint(equalTo: pageContainer.leadingAnchor),
            toolbarGlass.trailingAnchor.constraint(equalTo: pageContainer.trailingAnchor),
            toolbarGlass.bottomAnchor.constraint(equalTo: pageContainer.bottomAnchor),
            toolbarGlass.heightAnchor.constraint(equalToConstant: 58),

            controls.leadingAnchor.constraint(equalTo: toolbarGlass.contentView.leadingAnchor, constant: 5),
            controls.trailingAnchor.constraint(equalTo: toolbarGlass.contentView.trailingAnchor, constant: -5),
            controls.topAnchor.constraint(equalTo: toolbarGlass.contentView.topAnchor, constant: 5),
            controls.bottomAnchor.constraint(equalTo: toolbarGlass.contentView.bottomAnchor, constant: -5)
        ])
    }

    private func makeMoreButton() -> UIButton {
        let button = makeButton("ellipsis", label: "Más", action: #selector(reloadPage))
        button.menu = UIMenu(children: [
            UIAction(title: "Guardar marcador", image: UIImage(systemName: "bookmark")) { [weak self] _ in
                self?.saveCurrentBookmark()
            },
            UIAction(title: "Marcadores", image: UIImage(systemName: "book")) { [weak self] _ in
                self?.showBookmarks()
            },
            UIAction(title: "Historial", image: UIImage(systemName: "clock.arrow.circlepath")) { [weak self] _ in
                self?.showHistory()
            },
            UIAction(title: "Compartir", image: UIImage(systemName: "square.and.arrow.up")) { [weak self] _ in
                self?.sharePage()
            }
        ])
        button.showsMenuAsPrimaryAction = true
        return button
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
        addressField.text = query

        guard !query.isEmpty else {
            loadHome()
            return
        }

        guard let url = Self.webSearchURL(query: query) else {
            presentStoreAlert(title: "No se pudo buscar", message: "La consulta no se pudo convertir en una dirección válida.")
            return
        }

        // Search results come only from Linden's own published search index.
        // The iOS web renderer remains WKWebView unless Apple grants Linden the
        // alternative-engine entitlement for an eligible distribution region.
        webView.load(URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 20))
    }

    private func loadHome() {
        currentQuery = ""
        isShowingSearch = true
        addressField.text = ""
        webView.loadHTMLString(
            renderSearchHTML(query: "", providerJSON: ""),
            baseURL: Self.searchBaseURL
        )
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

    @objc private func stopLoading() {
        webView.stopLoading()
        progressView.alpha = 0
    }

    @objc private func showTabs() {
        let sheet = UIAlertController(title: "Pestañas", message: "\(tabs.count) abiertas", preferredStyle: .actionSheet)
        for (index, tab) in tabs.enumerated() {
            let host = tab.url?.host ?? "Nueva pestaña"
            let prefix = index == activeTab ? "Actual · " : ""
            let name = prefix + (tab.title?.isEmpty == false ? tab.title! : host)
            sheet.addAction(UIAlertAction(title: name, style: .default) { [weak self] _ in
                self?.selectTab(index)
            })
        }
        sheet.addAction(UIAlertAction(title: "Nueva pestaña", style: .default) { [weak self] _ in
            self?.openTab(request: nil)
        })
        if tabs.count > 1 {
            sheet.addAction(UIAlertAction(title: "Cerrar pestaña", style: .destructive) { [weak self] _ in
                self?.closeActiveTab()
            })
        }
        sheet.addAction(UIAlertAction(title: "Cancelar", style: .cancel))
        if let popover = sheet.popoverPresentationController {
            popover.sourceView = view
            popover.sourceRect = CGRect(x: view.bounds.midX, y: view.bounds.maxY - 20, width: 1, height: 1)
        }
        present(sheet, animated: true)
    }

    private func pin(_ tab: WKWebView) {
        tab.translatesAutoresizingMaskIntoConstraints = false
        pageContainer.insertSubview(tab, belowSubview: toolbarGlass)
        NSLayoutConstraint.activate([
            tab.topAnchor.constraint(equalTo: progressView.bottomAnchor, constant: 8),
            tab.leadingAnchor.constraint(equalTo: pageContainer.leadingAnchor),
            tab.trailingAnchor.constraint(equalTo: pageContainer.trailingAnchor),
            tab.bottomAnchor.constraint(equalTo: toolbarGlass.topAnchor, constant: -12)
        ])
    }

    private func refreshTabBar() {
        tabBar.arrangedSubviews.forEach { view in
            tabBar.removeArrangedSubview(view)
            view.removeFromSuperview()
        }
        for (index, tab) in tabs.enumerated() {
            let button = UIButton(type: .system)
            let host = tab.url?.host ?? "Inicio"
            let name = tab.title?.isEmpty == false ? tab.title! : host
            button.setTitle(index == activeTab ? "• \(name)" : name, for: .normal)
            button.setTitleColor(index == activeTab ? brass : UIColor(white: 1, alpha: 0.72), for: .normal)
            button.titleLabel?.font = .systemFont(ofSize: 12, weight: index == activeTab ? .semibold : .regular)
            button.titleLabel?.lineBreakMode = .byTruncatingTail
            button.backgroundColor = index == activeTab ? surface : .clear
            button.layer.cornerRadius = 8
            button.contentEdgeInsets = UIEdgeInsets(top: 0, left: 8, bottom: 0, right: 8)
            button.tag = index
            button.addTarget(self, action: #selector(selectTabFromBar(_:)), for: .touchUpInside)
            tabBar.addArrangedSubview(button)
        }
    }

    @objc private func selectTabFromBar(_ sender: UIButton) {
        selectTab(sender.tag)
    }

    private func openTab(request: URLRequest?) {
        let tab = WKWebView(frame: .zero, configuration: webView.configuration)
        configureWebView(tab)
        tabs.append(tab)
        pin(tab)
        selectTab(tabs.count - 1)
        if let request, let url = request.url, ["http", "https"].contains(url.scheme?.lowercased() ?? "") {
            tab.load(request)
        } else {
            performSearch(query: "")
        }
    }

    private func selectTab(_ index: Int) {
        guard tabs.indices.contains(index) else { return }
        activeTab = index
        webView = tabs[index]
        for (offset, tab) in tabs.enumerated() {
            tab.isHidden = offset != index
        }
        observePageProgress()
        let url = webView.url
        let searching = url.map { Self.isSearchURL($0) || Self.isWebSearchURL($0) } ?? true
        isShowingSearch = searching
        if searching {
            addressField.text = currentQuery
        } else if let url {
            addressField.text = url.absoluteString
        }
        updateNavigationControls()
        refreshTabBar()
    }

    private func closeTab(_ tab: WKWebView) {
        guard tabs.count > 1, let index = tabs.firstIndex(where: { $0 === tab }) else { return }
        tabs.remove(at: index)
        tabQueries.removeValue(forKey: ObjectIdentifier(tab))
        tab.removeFromSuperview()
        selectTab(min(index, tabs.count - 1))
    }

    private func closeActiveTab() {
        guard tabs.indices.contains(activeTab) else { return }
        closeTab(tabs[activeTab])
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

    private var currentBrowserURL: URL? {
        guard let url = webView.url else { return nil }
        guard Self.isSearchURL(url) else { return url }
        var components = URLComponents(url: url, resolvingAgainstBaseURL: false)
        components?.queryItems = [URLQueryItem(name: "q", value: currentQuery)]
        return components?.url ?? url
    }

    private var historyStorePath: String {
        storePath(named: "history.json")
    }

    private var bookmarkStorePath: String {
        storePath(named: "bookmarks.json")
    }

    private func storePath(named filename: String) -> String {
        let support = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask).first
            ?? FileManager.default.temporaryDirectory
        return support.appendingPathComponent("Linden", isDirectory: true)
            .appendingPathComponent(filename, isDirectory: false).path
    }

    private func storeStatus(_ pointer: UnsafeMutablePointer<CChar>?) -> String? {
        guard let pointer else { return nil }
        defer { linden_string_free(pointer) }
        return String(cString: pointer)
    }

    private func recordVisit(url: URL, title: String) {
        let path = historyStorePath
        let pageTitle = title.isEmpty ? (url.host ?? url.absoluteString) : title
        let status = path.withCString { pathPointer in
            url.absoluteString.withCString { urlPointer in
                pageTitle.withCString { titlePointer in
                    storeStatus(linden_history_record(pathPointer, urlPointer, titlePointer))
                }
            }
        }
        if status != "ok" {
            NSLog("Linden could not save browser history: %@", status ?? "storage unavailable")
        }
    }

    private func readStoredPages(from path: String, using load: (UnsafePointer<CChar>?) -> UnsafeMutablePointer<CChar>?) -> [LindenStoredPage]? {
        let encoded = path.withCString { pointer -> String? in
            guard let value = load(pointer) else { return nil }
            defer { linden_string_free(value) }
            return String(cString: value)
        }
        guard let encoded, let data = encoded.data(using: .utf8) else { return nil }
        do {
            return try JSONDecoder().decode([LindenStoredPage].self, from: data)
        } catch {
            NSLog("Linden could not decode browser storage: %@", error.localizedDescription)
            return nil
        }
    }

    private func historyEntries() -> [LindenStoredPage]? {
        readStoredPages(from: historyStorePath, using: linden_history_list)
    }

    private func bookmarkEntries() -> [LindenStoredPage]? {
        readStoredPages(from: bookmarkStorePath, using: linden_bookmark_list)
    }

    private func openStoredPage(_ entry: LindenStoredPage) {
        guard let url = URL(string: entry.url) else { return }
        if Self.isSearchURL(url) {
            let query = URLComponents(url: url, resolvingAgainstBaseURL: false)?
                .queryItems?.first(where: { $0.name == "q" })?.value ?? ""
            performSearch(query: query)
        } else {
            isShowingSearch = false
            addressField.text = url.absoluteString
            webView.load(URLRequest(url: url))
        }
    }

    private func presentBrowserSheet(_ sheet: UIAlertController) {
        if let popover = sheet.popoverPresentationController {
            popover.sourceView = view
            popover.sourceRect = CGRect(x: view.bounds.midX, y: view.bounds.maxY - 30, width: 1, height: 1)
        }
        present(sheet, animated: true)
    }

    private func saveCurrentBookmark() {
        guard let url = currentBrowserURL, !(Self.isSearchURL(url) && currentQuery.isEmpty) else {
            presentStoreAlert(title: "No hay una página para guardar", message: "Abre una página o realiza una búsqueda antes de añadir un marcador.")
            return
        }
        let path = bookmarkStorePath
        let title = (webView.title?.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty == false)
            ? webView.title! : (url.host ?? url.absoluteString)
        let status = path.withCString { pathPointer in
            url.absoluteString.withCString { urlPointer in
                title.withCString { titlePointer in
                    storeStatus(linden_bookmark_add(pathPointer, urlPointer, titlePointer))
                }
            }
        }
        presentStoreAlert(
            title: status == "ok" ? "Marcador guardado" : "No se pudo guardar",
            message: status == "ok" ? title : (status ?? "El almacenamiento no está disponible.")
        )
    }

    private func showBookmarks() {
        guard let entries = bookmarkEntries() else {
            presentStoreAlert(title: "No se pudieron leer los marcadores", message: "El archivo local está dañado o no se puede acceder. Linden no lo sobrescribió.")
            return
        }
        let sheet = UIAlertController(
            title: "Marcadores",
            message: entries.isEmpty ? "Todavía no has guardado páginas." : "Páginas guardadas en este dispositivo.",
            preferredStyle: .actionSheet
        )
        for entry in entries.prefix(12) {
            sheet.addAction(UIAlertAction(title: entry.title, style: .default) { [weak self] _ in
                guard let self else { return }
                let options = UIAlertController(title: entry.title, message: entry.url, preferredStyle: .actionSheet)
                options.addAction(UIAlertAction(title: "Abrir", style: .default) { [weak self] _ in
                    self?.openStoredPage(entry)
                })
                options.addAction(UIAlertAction(title: "Eliminar marcador", style: .destructive) { [weak self] _ in
                    self?.removeBookmark(entry.url)
                })
                options.addAction(UIAlertAction(title: "Cancelar", style: .cancel))
                self.presentBrowserSheet(options)
            })
        }
        sheet.addAction(UIAlertAction(title: "Cerrar", style: .cancel))
        presentBrowserSheet(sheet)
    }

    private func removeBookmark(_ url: String) {
        let path = bookmarkStorePath
        let status = path.withCString { pathPointer in
            url.withCString { urlPointer in
                storeStatus(linden_bookmark_remove(pathPointer, urlPointer))
            }
        }
        presentStoreAlert(
            title: status == "ok" ? "Marcador eliminado" : "No se pudo eliminar",
            message: status == "ok" ? "La página se quitó de tus marcadores." : (status ?? "El almacenamiento no está disponible.")
        )
    }

    private func showHistory() {
        guard let entries = historyEntries() else {
            presentStoreAlert(title: "No se pudo leer el historial", message: "El archivo local está dañado o no se puede acceder. Linden no lo sobrescribió.")
            return
        }
        let sheet = UIAlertController(
            title: "Historial",
            message: entries.isEmpty ? "Todavía no hay páginas en el historial." : "Últimas páginas abiertas en este dispositivo.",
            preferredStyle: .actionSheet
        )
        for entry in entries.prefix(12) {
            sheet.addAction(UIAlertAction(title: entry.title, style: .default) { [weak self] _ in
                self?.openStoredPage(entry)
            })
        }
        if !entries.isEmpty {
            sheet.addAction(UIAlertAction(title: "Borrar historial", style: .destructive) { [weak self] _ in
                self?.clearHistory()
            })
        }
        sheet.addAction(UIAlertAction(title: "Cerrar", style: .cancel))
        presentBrowserSheet(sheet)
    }

    private func clearHistory() {
        let status = historyStorePath.withCString { pathPointer in
            storeStatus(linden_history_clear(pathPointer))
        }
        presentStoreAlert(
            title: status == "ok" ? "Historial eliminado" : "No se pudo borrar",
            message: status == "ok" ? "Los marcadores se conservaron." : (status ?? "El almacenamiento no está disponible.")
        )
    }

    private func presentStoreAlert(title: String, message: String) {
        let alert = UIAlertController(title: title, message: message, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "Aceptar", style: .default))
        present(alert, animated: true)
    }

    @objc private func sharePage() {
        guard let currentURL = currentBrowserURL ?? URL(string: Self.searchBaseURL.absoluteString) else { return }
        let sharedURL = currentURL
        let activity = UIActivityViewController(activityItems: [sharedURL], applicationActivities: nil)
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

    private static let searchHost = "ftrevino739-ctrl.github.io"
    private static let searchPath = "/Linden/web-demo/search/"
    private static let searchBaseURL = URL(string: "https://ftrevino739-ctrl.github.io/Linden/web-demo/search/?q=")!

    private static func webSearchURL(query: String) -> URL? {
        var components = URLComponents(string: "https://ftrevino739-ctrl.github.io/Linden/web-demo/search/")
        components?.queryItems = [
            URLQueryItem(name: "q", value: query)
        ]
        return components?.url
    }

    private static func isWebSearchURL(_ url: URL) -> Bool {
        url.scheme?.lowercased() == "https" &&
            url.host?.lowercased() == "ftrevino739-ctrl.github.io" &&
            (url.path == "/Linden/search" || url.path == "/Linden/search/" ||
             url.path == "/Linden/web-demo/search" || url.path == "/Linden/web-demo/search/") &&
            URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems?.contains(where: { $0.name == "q" }) == true
    }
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
        let tab = WKWebView(frame: .zero, configuration: configuration)
        configureWebView(tab)
        tabs.append(tab)
        pin(tab)
        selectTab(tabs.count - 1)
        return tab
    }

    func webViewDidClose(_ webView: WKWebView) {
        closeTab(webView)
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
        guard webView === self.webView else { return }
        progressView.progress = 0.05
        progressView.alpha = 1
        if let url = webView.url, Self.isWebSearchURL(url) {
            isShowingSearch = true
            addressField.text = currentQuery
        } else if let url = webView.url, !Self.isSearchURL(url) {
            isShowingSearch = false
            addressField.text = url.absoluteString
        }
        updateNavigationControls()
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        guard webView === self.webView else {
            refreshTabBar()
            return
        }
        guard let url = webView.url else { return }
        let isSearch = Self.isSearchURL(url) || Self.isWebSearchURL(url)
        isShowingSearch = isSearch
        addressField.text = isSearch ? currentQuery : url.absoluteString
        if let storedURL = currentBrowserURL, !isSearch || !currentQuery.isEmpty {
            let title = isSearch ? currentQuery : (webView.title ?? url.host ?? url.absoluteString)
            recordVisit(url: storedURL, title: title)
        }
        updateNavigationControls()
        refreshTabBar()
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
